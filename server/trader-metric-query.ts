import { isAddress } from "viem";
import { executedTrades } from "../src/features/perps-analytics/activity-query.js";
import { count, record } from "../src/features/perps-analytics/history.js";
import type { AffiliateReferral } from "../src/features/perps-analytics/affiliate-query.js";
import { marketToken } from "../src/lib/market-token.js";
import { searchPerpsAnalytics } from "./perps-analytics-search.js";

export interface TraderDay { day: number; address: string; token: string; volume: number }
type Scope = { partnerId: string; chainId: number; referrals?: AffiliateReferral[] };
function executionFilters(scope: Scope, start: number, end: number) {
  const filters: unknown[] = [executedTrades, { term: { "partnerId.keyword": scope.partnerId } },
    { term: { "chainId.keyword": String(scope.chainId) } }, { range: { timestamp: { gte: start, lte: end } } }];
  if (scope.referrals) filters.push({ bool: { minimum_should_match: 1, should: scope.referrals.map(({ address, linkedAt }) => ({
    bool: { filter: [{ term: { "user.keyword": { value: address, case_insensitive: true } } }, { range: { timestamp: { gte: linkedAt } } }] },
  })) } });
  return filters;
}

// Composite pagination enumerates distinct keys across shards before ranking or deduplicating.
async function visitBuckets(filters: unknown[], sources: object[], metric: object, signal: AbortSignal, visit: (key: Record<string, unknown>, n: number) => void) {
  let after: Record<string, unknown> | undefined;
  do {
    signal.throwIfAborted();
    const result = record(await searchPerpsAnalytics("orbs-perps2.*", {
      size: 0, track_total_hits: false, timeout: "7s", query: { bool: { filter: filters } },
      aggs: { groups: { composite: { size: 1000, sources, after }, aggs: { metric } } },
    }, "timed_out,_shards.failed,aggregations.groups", signal));
    if (result.timed_out !== false || record(result._shards).failed !== 0) throw new Error("Incomplete trade index");
    const groups = record(record(result.aggregations).groups);
    if (!Array.isArray(groups.buckets)) throw new Error("Invalid trader buckets");
    for (const item of groups.buckets) {
      const bucket = record(item);
      visit(record(bucket.key), count(record(bucket.metric).value));
    }
    after = groups.buckets.length === 1000 && groups.after_key ? record(groups.after_key) : undefined;
  } while (after);
}
function addressKey(value: unknown) {
  if (typeof value !== "string" || !isAddress(value, { strict: false })) throw new Error("Invalid trader address");
  return value.toLowerCase();
}
const wallet = { wallet: { terms: { field: "user.keyword" } } };
export async function traderBuckets(scope: Scope, start: number, end: number, signal: AbortSignal) {
  const days: TraderDay[] = [];
  const firsts = new Map<string, number>();
  if (scope.referrals?.length === 0) return { days, firsts };
  await Promise.all([
    visitBuckets(executionFilters(scope, start, end), [
      { day: { date_histogram: { field: "timestamp", calendar_interval: "1d", time_zone: "UTC" } } },
      wallet, { symbol: { terms: { field: "symbol.keyword", missing_bucket: true } } },
    ], { sum: { field: "positionUsdMicros" } }, signal, (key, volume) => {
      if (key.symbol !== null && typeof key.symbol !== "string") throw new Error("Invalid token");
      days.push({ day: count(key.day), address: addressKey(key.wallet), token: key.symbol ? marketToken(key.symbol) : "", volume });
    }),
    // Look before the selected period so returning wallets are never called new.
    visitBuckets(executionFilters(scope, 0, end), [wallet], { min: { field: "timestamp" } }, signal, (key, timestamp) => {
      const address = addressKey(key.wallet);
      firsts.set(address, Math.min(firsts.get(address) ?? timestamp, timestamp));
    }),
  ]);
  return { days, firsts };
}
