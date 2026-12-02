import type { IncomingMessage, ServerResponse } from "node:http";
import { isAddress, parseUnits, zeroAddress, type Address } from "viem";
import { chainById } from "../src/config/supported-chains.js";
import { PERPS_DEPOSIT_AMOUNT } from "../src/features/onboarding/perps-deposit-amount.js";
import { isRecord } from "../src/features/onboarding/terms-policy.js";

const attempts = new Map<string, { count: number; until: number }>();

/** The live account balance is not a deposit receipt or a record of historical deposits. */
export async function hasPerpsTradingBalance(chainId: number, address: Address, fetcher: typeof fetch = fetch): Promise<boolean> {
  if (!chainById(chainId) || !isAddress(address) || address.toLowerCase() === zeroAddress) throw new Error("Invalid account.");
  const response = await fetcher(`https://perps-api.orbs.network/api/v1/user/${address}`, {
    headers: { Accept: "application/json", "X-Partner-Chain-Key": `global:${chainId}`, "X-Partner-ID": "global", "X-Chain-ID": String(chainId) },
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error("Trading balance unavailable.");
  const text = await response.text();
  if (text.length > 1_000_000) throw new Error("Invalid account response.");
  const data: unknown = JSON.parse(text);
  if (!isRecord(data) || !isRecord(data.user) || typeof data.user.address !== "string" || data.user.address.toLowerCase() !== address.toLowerCase() ||
    typeof data.user.balance !== "string" || !/^-?\d{1,78}$/.test(data.user.balance)) throw new Error("Invalid account response.");
  // The Perps account API reports balances in millionths of a collateral unit.
  return BigInt(data.user.balance) >= parseUnits(PERPS_DEPOSIT_AMOUNT, 6);
}

export async function perpsAccountBalanceHandler(request: IncomingMessage, response: ServerResponse): Promise<void> {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "private, no-store");
  const reply = (status: number, body: object) => response.writeHead(status).end(JSON.stringify(body));
  if (request.method !== "GET") { response.setHeader("Allow", "GET"); reply(405, { error: "Use GET." }); return; }
  const params = new URL(request.url ?? "/", "http://localhost").searchParams;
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
  try { reply(200, { hasBalance: await hasPerpsTradingBalance(chainId, address as Address) }); }
  catch { reply(503, { error: "Trading balance is temporarily unavailable. Try again." }); }
}
