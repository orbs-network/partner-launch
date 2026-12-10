import { walletPaymentCredit } from "./manual-payment-credits.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import { isAddress, isHash, zeroAddress } from "viem";
import { chainById } from "../src/config/supported-chains.js";
import { requestDatabase } from "./request-database.js";
import { InvalidDepositTransaction, PerpsDepositPending } from "./perps-deposit-errors.js";
import { servingOrigin } from "./request-origin.js";
import { recordPerpsDeposit, verifiedPerpsFunding } from "./perps-verified-funding.js";

const attempts = new Map<string, { count: number; until: number }>();

export async function perpsDepositsHandler(request: IncomingMessage, response: ServerResponse): Promise<void> {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "private, no-store");
  const reply = (status: number, body: object) => response.writeHead(status).end(JSON.stringify(body));
  if (request.method !== "GET" && request.method !== "POST") { response.setHeader("Allow", "GET, POST"); reply(405, { error: "Use GET or POST." }); return; }
  const registering = request.method === "POST";
  if (registering && (!request.headers.origin || request.headers.origin !== servingOrigin(request))) {
    reply(403, { error: "Record deposits from the partner portal." }); return;
  }
  const params = new URL(request.url ?? "/", "http://localhost").searchParams;
  const hashes = params.getAll("hash");
  const hash = params.get("hash") ?? undefined;
  if (hashes.length > 1 || (hash !== undefined && !isHash(hash))) { reply(400, { error: "Invalid deposit hash." }); return; }
  const chains = params.getAll("chainId"), addresses = params.getAll("address");
  const chainId = chains.length === 1 && /^[1-9]\d*$/.test(chains[0]) ? Number(chains[0]) : 0;
  const address = addresses.length === 1 ? addresses[0] : "";
  if (!Number.isSafeInteger(chainId) || !chainById(chainId) || !isAddress(address) || address.toLowerCase() === zeroAddress) { reply(400, { error: "Invalid wallet or network." }); return; }
  const now = Date.now();
  for (const [key, value] of attempts) if (value.until <= now) attempts.delete(key);
  const forwarded = request.headers["x-vercel-forwarded-for"];
  const key = process.env.VERCEL && typeof forwarded === "string" ? forwarded.split(",")[0].trim() : request.socket.remoteAddress ?? "unknown";
  const attempt = attempts.get(key);
  if (attempt ? ++attempt.count > 60 : attempts.size >= 10_000) { reply(429, { error: "Too many attempts. Try again shortly." }); return; }
  if (!attempt) attempts.set(key, { count: 1, until: now + 60_000 });
  try {
    if (registering) {
      if (!hash) { reply(400, { error: "A transaction hash is required." }); return; }
      await recordPerpsDeposit(requestDatabase(), chainId, address, hash);
      reply(200, { recorded: true });
    } else {
      const funding = await verifiedPerpsFunding(requestDatabase(), chainId, address, hash);
      const credit = !funding.hasDeposited && !hash ? await walletPaymentCredit(requestDatabase(), "perps", address, chainId) : undefined;
      reply(200, { ...funding, ...(credit && !credit.requestId ? { manualCreditId: credit.id } : {}) });
    }
  }
  catch (error) {
    if (error instanceof PerpsDepositPending) reply(202, { pending: true });
    else if (error instanceof InvalidDepositTransaction) reply(422, { error: error.message });
    else reply(503, { error: "Deposit history is temporarily unavailable. Try again." });
  }
}
