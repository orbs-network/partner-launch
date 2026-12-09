import type { IncomingMessage, ServerResponse } from "node:http";
import { sharedSnapshot } from "./shared-snapshot.js";
import { laneTokenInterest } from "./lane-token-interest.js";
import { topTokenInterest } from "./current-token-interest.js";
import { allowAnalyticsAttempt, analyticsReferrals, parseTraderScope } from "./perps-analytics-referrals.js";

async function readSnapshot(partnerId: string, chainId: number, affiliateId: string | null) {
  const signal = AbortSignal.timeout(16_000);
  if (!affiliateId) return { tokens: await laneTokenInterest(partnerId, chainId, signal), coverage: "lane-positions", updatedAt: Date.now() };
  const { referrals, indexed } = await analyticsReferrals(affiliateId, chainId);
  const tokens = await topTokenInterest(partnerId, chainId, referrals.map(referral => referral.address), signal);
  return { tokens, coverage: indexed ? "indexed-referrals" : "referrals", updatedAt: Date.now() };
}

// Share the scan across viewers and refreshes of the same lane and referral scope.
const snapshot = sharedSnapshot<Awaited<ReturnType<typeof readSnapshot>>>(60_000);

const lastComplete = new Map<string, Awaited<ReturnType<typeof readSnapshot>>>();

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
    const fresh = await snapshot(key, () => readSnapshot(partnerId, chainId, affiliateId));
    lastComplete.delete(key);
    if (lastComplete.size >= 256) lastComplete.delete(lastComplete.keys().next().value!);
    lastComplete.set(key, fresh);
    return reply(200, fresh);
  } catch {
    const previous = lastComplete.get(key);
    if (previous && Date.now() - previous.updatedAt <= 900_000) return reply(200, { ...previous, stale: true });
    return reply(503, { error: "Current open interest is unavailable." });
  }
}
