import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool } from "pg";
import { servingOrigin } from "./request-origin.js";
import { endWalletSession } from "./wallet-session.js";

export async function sessionLogoutHandler(request: IncomingMessage, response: ServerResponse, database?: Pool): Promise<void> {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "POST") { response.setHeader("Allow", "POST"); response.writeHead(405).end(JSON.stringify({ error: "Use POST." })); return; }
  const origin = servingOrigin(request);
  if (!origin || request.headers.origin !== origin || (request.headers["sec-fetch-site"] && request.headers["sec-fetch-site"] !== "same-origin")) {
    response.writeHead(403).end(JSON.stringify({ error: "Use the partner portal." })); return;
  }
  try {
    await endWalletSession(request, response, "wallet", database);
    await endWalletSession(request, response, "admin", database);
    response.writeHead(200).end(JSON.stringify({ ok: true }));
  } catch { response.writeHead(503).end(JSON.stringify({ error: "Could not revoke the session. Try again." })); }
}
