import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool } from "pg";
import { isAddress } from "viem";
import { requestDatabase } from "./request-database.js";
import { listWalletRequests } from "./request-repository.js";

/** `GET ?wallet=0x…`: public summaries scoped by the supplied address; connection alone is not server authentication. */
export async function walletRequestsHandler(request: IncomingMessage, response: ServerResponse, database?: Pool): Promise<void> {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "private, no-store");
  const reply = (code: number, body: object) => { response.writeHead(code).end(JSON.stringify(body)); };
  if (request.method !== "GET") { response.setHeader("Allow", "GET"); reply(405, { error: "Use GET." }); return; }
  if (request.headers["sec-fetch-site"] && request.headers["sec-fetch-site"] !== "same-origin") { reply(403, { error: "Use the partner portal." }); return; }
  const wallets = new URL(request.url ?? "", "http://localhost").searchParams.getAll("wallet");
  if (wallets.length !== 1 || !isAddress(wallets[0])) { reply(400, { error: "Enter a valid wallet address." }); return; }
  const wallet = wallets[0];
  try { reply(200, { requests: await listWalletRequests(database ?? requestDatabase(), wallet) }); }
  catch { reply(503, { error: "Your workspaces are temporarily unavailable." }); }
}
