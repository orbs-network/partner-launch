import { randomUUID } from "node:crypto";
import { servingOrigin } from "./request-origin.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool } from "pg";
import { AdminServiceError, AdminLoginError, adminEmail, createGoogleAdminSession, endAdminSession, signInChallenge } from "./admin-session.js";
import { requestDatabase } from "./request-database.js";
import { resolveWorkspaceChange } from "./workspace-change.js";
import { retryQueuedPerpsNotification } from "./retry-perps-notification.js";
import { approveSetupRequest } from "./request-repository.js";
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
    const admin = await adminEmail(request, origin);
    if (data.action === "session") { reply(200, admin ? { email: admin } : signInChallenge(request, response, origin)); return; }
    if (!admin) { reply(401, { error: "Sign in with your Orbs Google Workspace account." }); return; }
    if (data.action === "confirmChange" || data.action === "releaseChange") {
      if (typeof data.change !== "string" || typeof data.id !== "string" ||
          ![data.id, data.change].every(id => /^[a-f0-9-]{36}$/i.test(id))) { reply(400, { error: "Invalid change." }); return; }
      const row = await resolveWorkspaceChange(database ?? requestDatabase(), data.id, data.change, data.action === "confirmChange", true);
      reply(row ? 200 : 409, row ? { updated: true } : { error: "The change is in progress or already resolved." });
      return;
    }
    if (data.action === "retryQueued" || data.action === "approve" || data.action === "confirmDelivery" || data.action === "allowRetry") {
      if (typeof data.id !== "string" || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(data.id) || !Number.isSafeInteger(data.version)) {
        reply(400, { error: "Invalid workspace review." }); return;
      }
      const db = database ?? requestDatabase();
      if (data.action !== "approve" && !Number.isSafeInteger(data.attempt)) { reply(400, { error: "Invalid notification attempt." }); return; }
      if (data.action === "retryQueued") {
        const delivered = await retryQueuedPerpsNotification(db, data.id, Number(data.attempt));
        reply(delivered ? 200 : 409, delivered ? { updated: true } : { error: "The workspace changed. Refresh its details." });
        return;
      }
      const updated = data.action === "approve" ? await approveSetupRequest(db, data.id, admin, Number(data.version))
        : (await db.query(`UPDATE workspaces SET notification_state = $2,
            delivered_at = CASE WHEN $2 = 'delivered' THEN COALESCE(delivered_at, now()) ELSE delivered_at END
          WHERE id = $1 AND notification_state = 'sending' AND notification_attempts = $3
            AND notification_started_at < now() - interval '1 minute' RETURNING id`,
          [data.id, data.action === "confirmDelivery" ? "delivered" : "queued", data.attempt])).rowCount;
      reply(updated ? 200 : 409, updated ? { updated: true } : { error: "The workspace changed. Refresh its details." }); return;
    }
    if (data.action === "workspace") {
      if (typeof data.id !== "string" || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(data.id)) {
        reply(404, { error: "Workspace not found." }); return;
      }
      const workspace = await getAdminWorkspace(database ?? requestDatabase(), data.id);
      reply(workspace ? 200 : 404, workspace ?? { error: "Workspace not found." }); return;
    }
    if (data.action !== "list") { reply(400, { error: "Invalid action." }); return; }
    if (typeof data.page !== "number" || !Number.isSafeInteger(data.page) || data.page < 0 || data.page > 2_147_483_647 ||
      typeof data.search !== "string" || data.search.length > 160) { reply(400, { error: "Invalid workspace filters." }); return; }
    reply(200, await listAdminWorkspaces(database ?? requestDatabase(), data.page, data.search.trim()));
  } catch (error) {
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
