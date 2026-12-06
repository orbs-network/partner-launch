import { servingOrigin } from "./request-origin.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool } from "pg";
import { verifyAdminProof } from "./admin-session.js";
import { requestDatabase } from "./request-database.js";
import { addDexChange } from "./dex-changes.js";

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
  const admin = await verifyAdminProof(data.proof, request);
  if (!admin) { reply(401, { error: "Sign in with an authorized admin wallet.", signIn: true }); return; }
  if (typeof data.address !== "string" || data.address.toLowerCase() !== admin.toLowerCase()) { reply(403, { error: "Reconnect the signed admin wallet." }); return; }
  if (data.action !== "add-dex-change" && data.action !== "session") { reply(400, { error: "Invalid action." }); return; }
  if (data.action === "session") { reply(200, { authorized: true }); return; }
  try {
    const db = database ?? requestDatabase();
    if (!await addDexChange(db, data, admin)) { reply(400, { error: "Enter a valid product, title and description." }); return; }
    reply(201, { created: true });
  } catch {
    reply(503, { error: "DEX change storage is unavailable. Please try again." });
  }
}
