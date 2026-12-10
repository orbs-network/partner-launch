import { listAdminDeposits } from "./admin-deposits.js";
import { grantPaymentCredits } from "./manual-payment-credits.js";
import { NotificationRequestError } from "./setup-notification.js";
import { creditAddressError, maxCreditAddresses } from "../src/features/admin/admin-deposit.js";
import { randomUUID } from "node:crypto";
import { servingOrigin } from "./request-origin.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool } from "pg";
import { AdminServiceError, AdminLoginError, readAdminSession, createGoogleAdminSession, endAdminSession, signInChallenge } from "./admin-session.js";
import { requestDatabase } from "./request-database.js";
import { retryQueuedWorkspaceNotification } from "./retry-workspace-notification.js";
import { approveSetupRequest } from "./request-repository.js";
import { adminWorkspaceTotals } from "./admin-workspace-totals.js";
import { getAdminWorkspace, listAdminWorkspaces } from "./admin-workspaces.js";

async function jsonBody(request: IncomingMessage): Promise<unknown> {
  const parsed = (request as IncomingMessage & { body?: unknown }).body;
  if (parsed !== undefined) {
    const raw = typeof parsed === "string" ? parsed : JSON.stringify(parsed);
    if (Buffer.byteLength(raw) > 8192) throw new Error("too large");
    return JSON.parse(raw);
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const part of request) {
    const chunk = Buffer.from(part);
    size += chunk.length;
    if (size > 8192) throw new Error("too large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export async function adminRequestsHandler(request: IncomingMessage, response: ServerResponse, database?: Pool): Promise<void> {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "private, no-store");
  const reply = (status: number, body: object) => { response.writeHead(status).end(JSON.stringify(body)); };
  if (request.method !== "POST") { response.setHeader("Allow", "POST"); reply(405, { error: "Use POST." }); return; }
  if (request.headers["content-type"]?.split(";")[0].trim() !== "application/json") { reply(415, { error: "Send JSON." }); return; }
  const host = request.headers.host;
  const origin = servingOrigin(request);
  if (!host || /[\s,/@?#]/.test(host) || !origin || request.headers.origin !== origin ||
    (request.headers["sec-fetch-site"] && request.headers["sec-fetch-site"] !== "same-origin")) { reply(403, { error: "Use the partner portal." }); return; }
  let body: unknown;
  try { body = await jsonBody(request); } catch { reply(400, { error: "Send a valid request." }); return; }
  if (!body || typeof body !== "object" || Array.isArray(body)) { reply(400, { error: "Send a valid request." }); return; }
  const data = body as Record<string, unknown>;
  try {
    if (data.action === "login") {
      reply(200, await createGoogleAdminSession(request, response, origin, data.credential));
      return;
    }
    if (data.action === "logout") {
      endAdminSession(response, origin);
      reply(200, { signedOut: true }); return;
    }
    const session = await readAdminSession(request, origin);
    if (data.action === "session") { reply(200, session ?? signInChallenge(request, response, origin)); return; }
    const admin = session?.email;
    if (!admin) { reply(401, { error: "Sign in with your Orbs Google Workspace account." }); return; }
    if (data.action === "grantCredits") {
      const { product, addresses } = data;
      if ((product !== "spot" && product !== "perps") || !Array.isArray(addresses) || !addresses.length || addresses.length > maxCreditAddresses ||
        !addresses.every((address, i) => typeof address === "string" && !creditAddressError(address, addresses.slice(0, i)))) {
        reply(400, { error: "Choose a product and enter distinct, valid wallet addresses." }); return;
      }
      reply(200, await grantPaymentCredits(database ?? requestDatabase(), {
        product, addresses: addresses.map(address => address.trim().toLowerCase()), email: admin, origin,
      }, data));
      return;
    }
    if (data.action === "deposits") {
      if (typeof data.page !== "number" || !Number.isSafeInteger(data.page) || data.page < 0 || data.page > 2147483647) {
        reply(400, { error: "Invalid deposits page." }); return;
      }
      const search = data.search === undefined ? "" : data.search;
      if (typeof search !== "string" || search.length > 160 || search.includes("\0")) {
        reply(400, { error: "Invalid deposits search." }); return;
      }
      reply(200, await listAdminDeposits(database ?? requestDatabase(), data.page, search.trim())); return;
    }
    if (data.action === "retryQueued" || data.action === "approve" || data.action === "confirmDelivery" || data.action === "allowRetry") {
      if (typeof data.id !== "string" || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(data.id) || !Number.isSafeInteger(data.version)) {
        reply(400, { error: "Invalid workspace review." }); return;
      }
      const db = database ?? requestDatabase();
      if (data.action !== "approve" && !Number.isSafeInteger(data.attempt)) { reply(400, { error: "Invalid notification attempt." }); return; }
      // Structured operator events for the hosting log drain. Never log request bodies or credentials.
      const audit = (outcome: string) => console.info(JSON.stringify({ event: "admin_workspace_action", actor: admin,
        workspaceId: data.id, action: data.action, version: data.version, attempt: Number.isSafeInteger(data.attempt) ? Number(data.attempt) : undefined, outcome }));
      audit("requested");
      if (data.action === "retryQueued") {
        const delivered = await retryQueuedWorkspaceNotification(db, data.id, Number(data.attempt));
        audit(delivered ? "applied" : "conflict");
        reply(delivered ? 200 : 409, delivered ? { updated: true } : { error: "The workspace changed. Refresh its details." });
        return;
      }
      const updated = data.action === "approve" ? await approveSetupRequest(db, data.id, admin, Number(data.version))
        : (await db.query(`UPDATE workspaces SET notification_state = $2,
            delivered_at = CASE WHEN $2 = 'delivered' THEN COALESCE(delivered_at, now()) ELSE delivered_at END
          WHERE id = $1 AND notification_state = 'sending' AND notification_attempts = $3
            AND notification_started_at < now() - interval '1 minute' RETURNING id`,
          [data.id, data.action === "confirmDelivery" ? "delivered" : "queued", data.attempt])).rowCount;
      audit(updated ? "applied" : "conflict");
      reply(updated ? 200 : 409, updated ? { updated: true } : { error: "The workspace changed. Refresh its details." }); return;
    }
    if (data.action === "workspace" || data.action === "totals") {
      if (typeof data.id !== "string" || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(data.id)) {
        reply(404, { error: "Workspace not found." }); return;
      }
      const workspace = await getAdminWorkspace(database ?? requestDatabase(), data.id);
      if (!workspace) reply(404, { error: "Workspace not found." });
      else reply(200, data.action === "totals" ? await adminWorkspaceTotals(workspace) : workspace); return;
    }
    if (data.action !== "list") { reply(400, { error: "Invalid action." }); return; }
    if (typeof data.page !== "number" || !Number.isSafeInteger(data.page) || data.page < 0 || data.page > 2_147_483_647 ||
      typeof data.search !== "string" || data.search.length > 160) { reply(400, { error: "Invalid workspace filters." }); return; }
    reply(200, await listAdminWorkspaces(database ?? requestDatabase(), data.page, data.search.trim()));
  } catch (error) {
    if (error instanceof NotificationRequestError) { reply(error.status, { error: error.message }); return; }
    if (data.action === "deposits" || data.action === "grantCredits") {
      reply(503, { error: "Deposit storage is unavailable. Try again." }); return;
    }
    if (error instanceof AdminLoginError) { reply(403, { error: error.message }); return; }
    if (["session", "login", "logout"].includes(String(data.action))) {
      const requestId = randomUUID();
      console.error("Admin authentication unavailable", { requestId, action: data.action, reason: error instanceof AdminServiceError ? error.reason : "session_failure" });
      response.setHeader("X-Request-Id", requestId);
      reply(503, { error: "Admin sign-in is temporarily unavailable. Try again." });
      return;
    }
    reply(503, { error: (data.action === "list" || data.action === "workspace") ? "Workspaces could not be loaded. Try again." : "DEX change storage is unavailable. Please try again." });
  }
}
