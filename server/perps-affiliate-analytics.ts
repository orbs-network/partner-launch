import { allowAnalyticsAttempt, analyticsReferrals, ReferralCoverageUnavailable, UnknownAnalyticsWorkspace } from "./perps-analytics-referrals.js";
import { API_TIMEOUT_MS } from "../src/config/api-timeout.js";
import { lastInterestInterval, readInterest24hAgo } from "../src/features/perps-analytics/interest-comparison.js";
import { loadAffiliateOpenInterest } from "./affiliate-open-interest.js";
import { MAX_ANALYTICS_REFERRALS, searchPerpsAnalytics } from "./perps-analytics-search.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import { chainById } from "../src/config/supported-chains.js";
import { validateAffiliateId } from "../src/features/onboarding/affiliate-id.js";
import { isAnalyticsRange } from "../src/lib/analytics-range.js";
import type { PerpsAnalyticsRange } from "../src/features/perps-analytics/range.js";
import { buildAffiliateAnalyticsQuery, parseAffiliateAnalytics, type AffiliateActivity, type AffiliateReferral } from "../src/features/perps-analytics/affiliate-query.js";

async function loadActivity(chainId: number, referrals: AffiliateReferral[], now: number, range: PerpsAnalyticsRange): Promise<AffiliateActivity | null> {
  if (!referrals.length) return { dailyTrades: { current: 0, prior: 0 }, lifetime: { trades: 0, deposits: 0, withdrawals: 0 }, previous: { trades: 0, volume: 0 }, recordedVolume: 0, volume24h: 0, activity: { volume: 0, trades: 0, traders: 0, average: null, deposits: 0, withdrawals: 0, liquidations: 0, intervals: [], markets: [] } };
  if (referrals.length > MAX_ANALYTICS_REFERRALS) return null;
  try {
    return parseAffiliateAnalytics(await searchPerpsAnalytics("orbs-perps2.*", buildAffiliateAnalyticsQuery(chainId, referrals, now, range)));
  } catch { return null; }
}

export async function perpsAffiliateAnalyticsHandler(request: IncomingMessage, response: ServerResponse): Promise<void> {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  const reply = (status: number, body: object) => response.writeHead(status).end(JSON.stringify(body));
  if (request.method !== "GET") { response.setHeader("Allow", "GET"); reply(405, { error: "Use GET." }); return; }
  if (!allowAnalyticsAttempt(request)) { reply(429, { error: "Too many requests. Try again shortly." }); return; }
  const params = new URL(request.url ?? "/", "http://localhost").searchParams;
  const ids = params.getAll("affiliateId"), chains = params.getAll("chainId"), ranges = params.getAll("range");
  const metrics = params.getAll("metric");
  if (metrics.length && (metrics.length !== 1 || metrics[0] !== "open-interest")) { reply(400, { error: "Invalid analytics metric." }); return; }
  const chainId = chains.length === 1 && /^[1-9]\d*$/.test(chains[0]) ? Number(chains[0]) : 0;
  if (ids.length !== 1 || validateAffiliateId(ids[0]) || !Number.isSafeInteger(chainId) || !chainById(chainId) || ranges.length !== 1 || !isAnalyticsRange(ranges[0])) { reply(400, { error: "Invalid affiliate analytics scope." }); return; }
  try {
    const now = Date.now(), range = ranges[0] as PerpsAnalyticsRange;
    let linked;
    try { linked = await analyticsReferrals(ids[0], chainId); }
    catch (error) {
      if (error instanceof UnknownAnalyticsWorkspace) { reply(404, { error: "No Perps workspace matches this Dex ID and network." }); return; }
      if (error instanceof ReferralCoverageUnavailable) { reply(503, { error: "DEX referral coverage is temporarily unavailable. Try again." }); return; }
      throw error;
    }
    const { referrals, indexed } = linked;
    const scope = { affiliateId: ids[0], chainId, range, updatedAt: now };
    const coverage = { referralCount: indexed ? null : referrals.length,
      ...(indexed ? { indexedWalletCount: referrals.length } : {}) };
    if (metrics[0] === "open-interest") {
      const interestHistory = await loadAffiliateOpenInterest(chainId, referrals, now, range).catch(() => null);
      const latest = lastInterestInterval(interestHistory ?? [], now, range);
      // Give the optional comparison only the time left in the existing request.
      const remaining = API_TIMEOUT_MS - (Date.now() - now) - 500;
      const openInterest24hAgo = latest && remaining > 0 ? await readInterest24hAgo(query => searchPerpsAnalytics("orbs-perps2.*", query,
        "timed_out,_shards.failed,aggregations.contributors.buckets.latest.top", AbortSignal.timeout(remaining)),
        latest.end, { partnerId: "global", chainIds: [String(chainId)] }, referrals).catch(() => null) : null;
      reply(200, { ...scope, ...coverage, scope: "affiliate", interestHistory, openInterest24hAgo });
    } else {
      const activity = await loadActivity(chainId, referrals, now, range);
      reply(200, { ...scope, ...coverage, scope: "affiliate", activity });
    }
  } catch { reply(503, { error: "Affiliate analytics is temporarily unavailable. Try again." }); }
}
