import { count, record as object, readComparisons, type DailyTrades, type LifetimeStats, type PreviousPeriod } from "./history.js";
import { API_TIMEOUT_MS } from "../../config/api-timeout.js";
import { activityQuery, comparisonQuery, dailyTradeAggregations, executedTrades } from "./activity-query.js";
import { parseActivity, type Activity } from "./analytics-details.js";
import type { PerpsAnalyticsRange } from "./range.js";

export type AffiliateReferral = { address: string; linkedAt: number };
export type AffiliateActivity = { dailyTrades: DailyTrades | null; lifetime: LifetimeStats; previous: PreviousPeriod; recordedVolume: number; volume24h: number; activity: Activity };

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
        ...dailyTradeAggregations(now),
      } },
      ...comparisonQuery(now, range),
      activity: activityQuery(now, range),
    },
  };
}

export function parseAffiliateAnalytics(value: unknown): AffiliateActivity {
  const result = object(value);
  if (result.timed_out !== false || count(object(result._shards).failed) !== 0) throw new Error("Incomplete analytics response");
  const aggs = object(result.aggregations), trades = object(aggs.trades);
  return { ...readComparisons(aggs), recordedVolume: count(object(trades.amount).value) / 1_000_000,
    volume24h: count(object(object(trades.day).amount).value) / 1_000_000, activity: parseActivity(aggs.activity) };
}
