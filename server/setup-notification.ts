import { workspaceNotificationLink } from "./workspace-notification-link.js";
import { setRemovalCookie } from "./workspace-removal-cookie.js";
import { servingOrigin } from "./request-origin.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool, PoolClient } from "pg";
import { isRecord } from "../src/features/onboarding/terms-policy.js";
import { requestDatabase } from "./request-database.js";
import { markRequestDelivered, saveSetupRequest, SetupAttemptChangedError, type NewSetupRequest } from "./request-repository.js";

import { lockPerpsWorkspace, PerpsWorkspaceExistsError } from "./perps-workspace-lock.js";

const MAX_BODY_BYTES = 16 * 1024;
// Best-effort protection per warm function instance. Use a Vercel WAF rate rule
// for a shared limit across instances.
const attempts = new Map<string, { count: number; until: number }>();

async function readBody(request: IncomingMessage): Promise<unknown> {
  const parsed = (request as IncomingMessage & { body?: unknown }).body;
  if (parsed !== undefined) {
    const raw = typeof parsed === "string" ? parsed : JSON.stringify(parsed);
    if (Buffer.byteLength(raw) > MAX_BODY_BYTES) throw new Error("too-large");
    return JSON.parse(raw);
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const part of request) {
    const chunk = Buffer.from(part);
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error("too-large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export function allowAttempt(request: IncomingMessage, scope = new URL(request.url ?? "/", "http://localhost").pathname, limit = 5): boolean {
  const now = Date.now();
  for (const [key, entry] of attempts) if (entry.until <= now) attempts.delete(key);
  const forwarded = request.headers["x-vercel-forwarded-for"];
  const ip = process.env.VERCEL && typeof forwarded === "string"
    ? forwarded.split(",")[0].trim() : request.socket.remoteAddress ?? "unknown";
  const key = `${scope}:${ip}`;
  const entry = attempts.get(key);
  if (entry) return ++entry.count <= limit;
  if (attempts.size >= 10_000) attempts.delete(attempts.keys().next().value!);
  attempts.set(key, { count: 1, until: now + 60_000 });
  return true;
}

export class NotificationRequestError extends Error {
  constructor(readonly status: number, message: string, readonly code?: string) { super(message); }
}

export async function setupNotificationHandler(request: IncomingMessage, response: ServerResponse, options: {
  unavailable: string;
  parseMode?: "HTML";
  prepare: (body: unknown) => { text: string; submittedAt: string; record?: NewSetupRequest } | Promise<{ text: string; submittedAt: string; record?: NewSetupRequest }>;
  authorize?: (body: unknown, request: IncomingMessage, response: ServerResponse) => Promise<void | "already_cancelled">;
  verifyStoredRequest?: (record: NewSetupRequest, transaction: PoolClient, body: unknown, origin: string, alreadyDelivered: boolean) => Promise<string>;
  verifyNewRequest?: (record: NewSetupRequest, transaction: PoolClient, body: unknown, summary: string) => Promise<{ html: string }>;
  afterDelivery?: () => Promise<void>;
  finalize?: () => Promise<void>;
  database?: Pool;
}): Promise<void> {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "private, no-store");
  const reply = (status: number, body: Record<string, unknown>) => {
    if (typeof body.error === "string") {
      const codes: Record<number, string> = { 400: "invalid_request", 401: "unauthorized", 403: "forbidden", 405: "method_not_allowed",
        409: "conflict", 413: "body_too_large", 415: "unsupported_media_type", 429: "rate_limited", 502: "notification_unconfirmed", 503: "service_unavailable" };
      body = { ...body, code: body.code ?? codes[status] ?? "request_failed", message: body.error, retryable: status === 429 || status === 503 };
    }
    response.writeHead(status).end(JSON.stringify(body));
  };
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    reply(405, { error: "Use POST." });
    return;
  }
  const origin = servingOrigin(request);
  if (!origin || request.headers.origin !== origin ||
    (request.headers["sec-fetch-site"] && request.headers["sec-fetch-site"] !== "same-origin")) {
    reply(403, { error: "Submit from the partner portal." });
    return;
  }
  if (request.headers["content-type"]?.split(";")[0].trim() !== "application/json") {
    reply(415, { error: "Send JSON." });
    return;
  }
  if (!allowAttempt(request, options.unavailable)) {
    response.setHeader("Retry-After", "60");
    reply(429, { error: "Too many attempts. Wait a minute and try again." });
    return;
  }
  let body: unknown;
  try { body = await readBody(request); }
  catch (cause) {
    const tooLarge = cause instanceof Error && cause.message === "too-large";
    reply(tooLarge ? 413 : 400, { error: tooLarge ? "Request is too large." : "Send valid JSON." });
    return;
  }
  let notification: { text: string; submittedAt: string; record?: NewSetupRequest };
  try { notification = await options.prepare(body); }
  catch (cause) {
    reply(cause instanceof NotificationRequestError ? cause.status : 400, { error: cause instanceof Error ? cause.message : "Check your setup details." });
    return;
  }
  const token = process.env.SPOT_TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.SPOT_TELEGRAM_CHAT_ID?.trim();
  const configured = !!token && /^\d+:[A-Za-z0-9_-]+$/.test(token) && !!chatId && /^-?[1-9]\d*$/.test(chatId);
  if (options.authorize) {
    try {
      if (await options.authorize(body, request, response) === "already_cancelled") {
        await options.finalize?.();
        reply(200, { cancelled: true });
        return;
      }
    }
    catch (error) {
      await options.finalize?.();
      if (error instanceof NotificationRequestError) reply(error.status, { error: error.message });
      else reply(403, { error: "Sign in with the owner wallet and check the request status." });
      return;
    }
  }
  const deliveryStatus = notification.record?.details.reviewOnly === true ? { status: "pending" } : {};
  let createdAt: Date | undefined;
  let attempt: number | undefined;
  let parseMode = options.parseMode;
  let database: Pool | undefined;
  let transaction: PoolClient | undefined;
  if (notification.record) {
    try {
      database = options.database ?? requestDatabase();
      transaction = await database.connect();
      await transaction.query("BEGIN");
      await lockPerpsWorkspace(transaction, notification.record);
      // The workspace, payment claim and notification reservation commit together.
      const stored = await saveSetupRequest(transaction, notification.record);
      const deliveredAt = stored.delivered_at;
      const saved = !!deliveredAt || !!stored.notification_state || stored.notification_skipped;
      const verifiedDetails = await options.verifyStoredRequest?.(notification.record, transaction, body, origin, saved);
      if (saved) {
        await transaction.query("COMMIT");
        transaction.release();
        transaction = undefined;
        if (notification.record.product === "spot") setRemovalCookie(request, response, notification.record.id, notification.record.accessToken);
        reply(200, { created: true, delivered: !!deliveredAt, ...(stored.notification_skipped ? { notificationSkipped: true } : {}), submittedAt: (deliveredAt ?? stored.created_at).toISOString(), ...deliveryStatus });
        return;
      }
      if (verifiedDetails) notification.text += "\n" + verifiedDetails;
      const operatorDetails = await options.verifyNewRequest?.(notification.record, transaction, body, notification.text);
      if (operatorDetails) { notification.text = operatorDetails.html; parseMode = "HTML"; }
      if (new URL(request.url ?? "/", "http://localhost").searchParams.get("skip-tg") === "true") {
        await transaction.query(`UPDATE workspaces SET details = details || '{"notificationSkipped":true}'::jsonb WHERE id = $1`, [notification.record.id]);
        await transaction.query("COMMIT");
        transaction.release();
        transaction = undefined;
        if (notification.record.product === "spot") setRemovalCookie(request, response, notification.record.id, notification.record.accessToken);
        reply(200, { created: true, delivered: false, notificationSkipped: true, submittedAt: stored.created_at.toISOString() });
        return;
      }
      const reservation = await transaction.query<{ notification_attempts: number }>(
        `UPDATE workspaces SET notification_state = 'sending', notification_attempts = notification_attempts + 1, notification_started_at = now()
         WHERE id = $1 AND delivered_at IS NULL AND (notification_state IS NULL OR notification_state = 'queued')
         RETURNING notification_attempts`, [notification.record.id]);
      if (!reservation.rowCount) throw new NotificationRequestError(409, "Your setup is saved. The team can check its notification before you retry.");
      attempt = reservation.rows[0].notification_attempts;
      await transaction.query("COMMIT");
      createdAt = stored.created_at;
      transaction.release();
      transaction = undefined;
    } catch (cause) {
      if (transaction) { await transaction.query("ROLLBACK").catch(() => {}); transaction.release(); }
      if (cause instanceof PerpsWorkspaceExistsError) {
        reply(409, { code: "perps_workspace_exists", error: cause.message });
        return;
      }
      if (cause instanceof SetupAttemptChangedError) {
        reply(409, { code: "attempt_changed", error: cause.message });
        return;
      }
      if (cause instanceof NotificationRequestError) { reply(cause.status, { error: cause.message, code: cause.code }); return; }
      if (cause && typeof cause === "object" && "code" in cause && cause.code === "23505" && "constraint" in cause && (cause.constraint === "portal_partner_id_unique" || cause.constraint === "portal_spot_deposit_partner")) {
        reply(409, notification.record.product === "spot"
          ? { code: "spot_app_id_taken", error: "This Spot Dex ID is already assigned." }
          : { code: "partner_id_taken", error: "A DEX with this name already exists. Choose another DEX name." });
        return;
      }
      if (cause && typeof cause === "object" && "code" in cause && cause.code === "23505" && "constraint" in cause && cause.constraint === "portal_perps_affiliate_id_unique") {
        reply(409, { code: "affiliate_id_taken", error: "This Dex ID is reserved. Contact the team about the existing setup." });
        return;
      }
      if (cause && typeof cause === "object" && "code" in cause && cause.code === "23505" && "constraint" in cause &&
          ["spot_deposit_draft_tag", "portal_partner_payments_chain_id_tx_hash_log_index_key"].includes(String(cause.constraint))) {
        reply(409, { code: "spot_fee_already_used", error: "This deployment fee belongs to another setup. Check My setups." });
        return;
      }
      if (cause && typeof cause === "object" && "code" in cause && cause.code === "23505" && "constraint" in cause && cause.constraint === "portal_perps_deposit_tx_unique") {
        reply(409, { error: "This deposit transaction has already been used for another setup." });
        return;
      }
      reply(503, { error: "Request storage is unavailable. Your details are kept here; please try again." });
      return;
    }
  }
  let accepted = false;
  try {
    if (!configured) throw new NotificationRequestError(503, options.unavailable);
    const upstream = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      // A definite rejection can be retried. Preserve the attempted delivery on timeout.
      redirect: "error", signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({ chat_id: chatId, parse_mode: parseMode, reply_markup: notification.record ? workspaceNotificationLink(notification.record.id) : undefined, link_preview_options: { is_disabled: true }, text: notification.text }),
    });
    const result: unknown = await upstream.json();
    if (isRecord(result) && result.ok === false && upstream.status >= 400 && upstream.status < 500) {
      if (upstream.status === 429) throw new NotificationRequestError(429, "The team’s notification channel is busy. Please try again shortly.");
      throw new NotificationRequestError(502, "The team’s notification channel rejected the message. Your details are saved. Contact support if this continues.");
    }
    if (!upstream.ok || !isRecord(result) || result.ok !== true || !isRecord(result.result) ||
      !Number.isSafeInteger(result.result.message_id) || (result.result.message_id as number) <= 0) throw new Error("delivery");
    accepted = true;
    let submittedAt = notification.submittedAt;
    if (notification.record && database) {
      if (attempt === undefined) throw new Error("Missing notification attempt.");
      const delivery = await markRequestDelivered(database, notification.record.id, notification.record.accessToken, attempt);
      submittedAt = delivery.toISOString();
      if (notification.record.product === "spot") setRemovalCookie(request, response, notification.record.id, notification.record.accessToken);
    }
    if (options.afterDelivery) await options.afterDelivery();
    // Never return Telegram's response, token, destination or error description.
    reply(200, { ...(createdAt ? { created: true } : {}), delivered: true, submittedAt, ...deliveryStatus });
  } catch (cause) {
    if (cause instanceof NotificationRequestError && database && notification.record) {
      // A definite rejection is safe to retry. An unknown outcome needs operator reconciliation.
      await database.query("UPDATE workspaces SET notification_state = 'queued' WHERE id = $1 AND notification_attempts = $2 AND notification_state = 'sending'", [notification.record.id, attempt]).catch(() => {});
    }
    if (createdAt) {
      reply(200, { created: true, delivered: false, submittedAt: createdAt.toISOString(), ...deliveryStatus });
    } else if (cause instanceof NotificationRequestError) reply(cause.status, { error: cause.message });
    else reply(502, { error: accepted
      ? "The team received your message, but the portal couldn’t save the confirmation. Check My setups before retrying."
      : "Delivery is unconfirmed. Contact the team to check the notification before retrying." });
  } finally {
    transaction?.release();
    await options.finalize?.();
  }
}
