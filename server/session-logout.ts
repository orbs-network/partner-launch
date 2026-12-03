import type { IncomingMessage, ServerResponse } from "node:http";
import { servingOrigin } from "./request-origin.js";

export function sessionLogoutHandler(request: IncomingMessage, response: ServerResponse): void {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "POST") { response.setHeader("Allow", "POST"); response.writeHead(405).end(JSON.stringify({ error: "Use POST." })); return; }
  const origin = servingOrigin(request);
  if (!origin || request.headers.origin !== origin || (request.headers["sec-fetch-site"] && request.headers["sec-fetch-site"] !== "same-origin")) {
    response.writeHead(403).end(JSON.stringify({ error: "Use the partner portal." })); return;
  }
  // Expire cookies issued by deployments that used database-backed sessions.
  response.setHeader("Set-Cookie", ["portal_wallet_session", "portal_admin_session"].map(name =>
    `${name}=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0${origin.startsWith("https://") ? "; Secure" : ""}`));
  response.writeHead(200).end(JSON.stringify({ ok: true }));
}
