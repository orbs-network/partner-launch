import { withTimeout } from "../src/lib/abort-signal.js";
import { setRemovalCookie } from "./workspace-removal-cookie.js";
import { servingOrigin } from "./request-origin.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool, PoolClient } from "pg";
import { isRecord } from "../src/features/onboarding/terms-policy.js";
import { requestDatabase } from "./request-database.js";
import { markRequestDelivered, saveSetupRequest, type NewSetupRequest } from "./request-repository.js";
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
  constructor(readonly status: number, message: string) { super(message); }
}

export async function setupNotificationHandler(request: IncomingMessage, response: ServerResponse, options: {
  unavailable: string;
  prepare: (body: unknown) => { text: string; submittedAt: string; record?: NewSetupRequest } | Promise<{ text: string; submittedAt: string; record?: NewSetupRequest }>;
  authorize?: (body: unknown, request: IncomingMessage, response: ServerResponse) => Promise<void>;
  beforeDelivery?: (record: NewSetupRequest, transaction: PoolClient) => Promise<void>;
  verifyNewRequest?: (record: NewSetupRequest, transaction: PoolClient, body: unknown) => Promise<string | void>;
  afterDelivery?: () => Promise<void>;
  finalize?: () => Promise<void>;
  database?: Pool;
}): Promise<void> {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "private, no-store");
  const reply = (status: number, body: object) => { response.writeHead(status).end(JSON.stringify(body)); };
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
  if (!token || !/^\d+:[A-Za-z0-9_-]+$/.test(token) || !chatId || !/^-?[1-9]\d*$/.test(chatId)) {
    reply(503, { error: options.unavailable });
    return;
  }
  if (options.authorize) {
    try { await options.authorize(body, request, response); }
    catch (error) {
      await options.finalize?.();
      if (error instanceof NotificationRequestError) reply(error.status, { error: error.message });
      else reply(403, { error: "Sign in with the owner wallet and check the request status." });
      return;
    }
  }
  let transaction: PoolClient | undefined;
  if (notification.record) {
    try {
      transaction = await (options.database ?? requestDatabase()).connect();
      await transaction.query("BEGIN");
      await lockPerpsWorkspace(transaction, notification.record);
      // The upsert locks the ID until delivery is recorded, serializing retries.
      const deliveredAt = await saveSetupRequest(transaction, notification.record);
      await options.beforeDelivery?.(notification.record, transaction);
      if (deliveredAt) {
        await transaction.query("COMMIT");
        transaction.release();
        transaction = undefined;
        if (!notification.record.details.unsignedSubmission) setRemovalCookie(request, response, notification.record.id, notification.record.accessToken);
        reply(200, { delivered: true, submittedAt: deliveredAt.toISOString() });
        return;
      }
      const operatorDetails = await options.verifyNewRequest?.(notification.record, transaction, body);
      if (operatorDetails) notification.text += "\n\n" + operatorDetails;
    } catch (cause) {
      if (transaction) { await transaction.query("ROLLBACK").catch(() => {}); transaction.release(); }
      if (cause instanceof PerpsWorkspaceExistsError) {
        reply(409, { code: "perps_workspace_exists", error: cause.message });
        return;
      }
      if (cause instanceof NotificationRequestError) { reply(cause.status, { error: cause.message }); return; }
      if (cause && typeof cause === "object" && "code" in cause && cause.code === "23505" && "constraint" in cause && cause.constraint === "portal_partner_id_unique") {
        reply(409, { code: notification.record.product === "spot" ? "spot_app_id_taken" : "partner_id_taken", error: "A DEX with this name already exists. Choose another DEX name." });
        return;
      }
      if (cause && typeof cause === "object" && "code" in cause && cause.code === "23505" && "constraint" in cause && cause.constraint === "portal_perps_affiliate_id_unique") {
        reply(409, { code: "affiliate_id_taken", error: "This Dex ID was just claimed. Start a new setup or contact support." });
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
  try {
    const upstream = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      signal: withTimeout(), redirect: "error",
      body: JSON.stringify({ chat_id: chatId, link_preview_options: { is_disabled: true }, text: notification.text }),
    });
    const result: unknown = await upstream.json();
    if (!upstream.ok || !isRecord(result) || result.ok !== true || !isRecord(result.result) ||
      !Number.isSafeInteger(result.result.message_id) || (result.result.message_id as number) <= 0) throw new Error("delivery");
    let submittedAt = notification.submittedAt;
    if (notification.record && transaction) {
      const delivery = await markRequestDelivered(transaction, notification.record.id, notification.record.accessToken);
      submittedAt = delivery.toISOString();
      await transaction.query("COMMIT");
      if (!notification.record.details.unsignedSubmission) setRemovalCookie(request, response, notification.record.id, notification.record.accessToken);
    }
    if (options.afterDelivery) await options.afterDelivery();
    // Never return Telegram's response, token, destination or error description.
    reply(200, { delivered: true, submittedAt });
  } catch {
    if (transaction) await transaction.query("ROLLBACK").catch(() => {});
    reply(502, { error: "We couldn’t confirm delivery to the team. Your details are kept here. Try again; if delivery was delayed, a retry may send another message." });
  } finally {
    transaction?.release();
    await options.finalize?.();
  }
}
