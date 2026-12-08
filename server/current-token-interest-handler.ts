import type { IncomingMessage, ServerResponse } from "node:http";
import { sharedSnapshot } from "./shared-snapshot.js";
import { indexedTraders, topTokenInterest } from "./current-token-interest.js";
import { allowAnalyticsAttempt, analyticsReferrals, parseTraderScope } from "./perps-analytics-referrals.js";

async function readSnapshot(partnerId: string, chainId: number, affiliateId: string | null) {
  const signal = AbortSignal.timeout(16_000);
  let addresses: string[];
  let coverage = "indexed-traders";
  if (affiliateId) {
    const { referrals, indexed } = await analyticsReferrals(affiliateId, chainId);
    coverage = indexed ? "indexed-referrals" : "referrals";
    addresses = referrals.map(referral => referral.address);
  } else {
    addresses = await indexedTraders(partnerId, chainId, signal);
  }
  const tokens = await topTokenInterest(partnerId, chainId, addresses, signal);
  return { tokens, coverage, updatedAt: Date.now() };
}

// Share the scan across viewers and refreshes of the same lane and referral scope.
const snapshot = sharedSnapshot<Awaited<ReturnType<typeof readSnapshot>>>(60_000);

export async function currentTokenInterestHandler(request: IncomingMessage, response: ServerResponse) {
  const reply = (status: number, body: unknown) => response.writeHead(status).end(JSON.stringify(body));
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "private, no-store");
  if (request.method !== "GET") { response.setHeader("Allow", "GET"); return reply(405, { error: "Use GET." }); }
  if (!allowAnalyticsAttempt(request)) return reply(429, { error: "Too many requests." });
  const params = new URL(request.url ?? "/", "http://localhost").searchParams;
  const scope = parseTraderScope(params);
  if (!scope) return reply(400, { error: "Invalid workspace." });
  const { partnerId, chainId, affiliateId } = scope;
  const key = JSON.stringify([partnerId, chainId, affiliateId]);
  try {
    return reply(200, await snapshot(key, () => readSnapshot(partnerId, chainId, affiliateId)));
  } catch {
    return reply(503, { error: "Current open interest is unavailable." });
  }
}
