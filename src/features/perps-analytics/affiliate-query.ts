import { API_TIMEOUT_MS } from "../../config/api-timeout.js";
import { activityQuery, executedTrades } from "./activity-query.js";
import { parseActivity, type Activity } from "./analytics-details.js";
import type { PerpsAnalyticsRange } from "./range.js";

export type AffiliateReferral = { address: string; linkedAt: number };
export type AffiliateActivity = { recordedVolume: number; volume24h: number; activity: Activity };

/** Attribute only recorded activity after each direct referral linked on this network. */
export function buildAffiliateAnalyticsQuery(chainId: number, referrals: AffiliateReferral[], now: number, range: PerpsAnalyticsRange) {
  return {
    size: 0, track_total_hits: false, timeout: `${API_TIMEOUT_MS}ms`,
    query: { bool: { filter: [
      { term: { "partnerId.keyword": "global" } }, { term: { "chainId.keyword": String(chainId) } },
      { range: { timestamp: { lte: now } } },
      { bool: { should: referrals.map(referral => ({ bool: { filter: [
        { term: { "user.keyword": { value: referral.address.toLowerCase(), case_insensitive: true } } },
        { range: { timestamp: { gte: referral.linkedAt } } },
      ] } })), minimum_should_match: 1 } },
    ] } },
    aggs: {
      trades: { filter: executedTrades, aggs: {
        amount: { sum: { field: "positionUsdMicros" } },
        day: { filter: { range: { timestamp: { gte: now - 86_400_000, lte: now } } }, aggs: { amount: { sum: { field: "positionUsdMicros" } } } },
      } },
      activity: activityQuery(now, range),
    },
  };
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid analytics response");
  return value as Record<string, unknown>;
}
function count(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new Error("Invalid analytics value");
  return value;
}

export function parseAffiliateAnalytics(value: unknown): AffiliateActivity {
  const result = object(value);
  if (result.timed_out !== false || count(object(result._shards).failed) !== 0) throw new Error("Incomplete analytics response");
  const aggs = object(result.aggregations), trades = object(aggs.trades);
  return { recordedVolume: count(object(trades.amount).value) / 1_000_000,
    volume24h: count(object(object(trades.day).amount).value) / 1_000_000, activity: parseActivity(aggs.activity) };
}
