import type { AffiliateReferral } from "../src/features/perps-analytics/affiliate-query.js";
import { count, intervalBuckets, intervalHistogram, record, type HistoryPoint } from "../src/features/perps-analytics/history.js";
import type { PerpsAnalyticsRange } from "../src/features/perps-analytics/range.js";
import { API_TIMEOUT_MS } from "../src/config/api-timeout.js";
import { MAX_ANALYTICS_REFERRALS, searchPerpsAnalytics } from "./perps-analytics-search.js";

const notional = "totalPositionUsdNotionalMicros";

export async function loadAffiliateOpenInterest(chainId: number, referrals: AffiliateReferral[], now: number, range: PerpsAnalyticsRange): Promise<HistoryPoint[]> {
  if (referrals.length > MAX_ANALYTICS_REFERRALS) throw new Error("Too many referred wallets");
  const histogram = intervalHistogram(now, range);
  const { min, max } = histogram.extended_bounds;
  const step = histogram.fixed_interval === "1h" ? 3_600_000 : 86_400_000;
  const first = Math.floor(min / step) * step;
  const wallets = referrals.filter(wallet => wallet.linkedAt <= max);
  if (!wallets.length) return Array.from({ length: Math.floor((max - first) / step) + 1 }, (_, i) => ({ timestamp: first + i * step, value: 0 }));

  // Bound each search below Elasticsearch's bucket limit, including a full year of history.
  const batchSize = Math.max(1, Math.floor(8_000 / (wallets.length + 1)));
  const filters = wallets.map(({ address, linkedAt }) => ({ bool: { filter: [
    { term: { "user.keyword": { value: address.toLowerCase(), case_insensitive: true } } },
    { range: { timestamp: { gte: linkedAt } } },
  ] } }));
  const points: HistoryPoint[] = [];
  for (let start = first; start <= max; start += step * batchSize) {
    const end = Math.min(max, start + step * batchSize - 1);
    const query = {
      size: 0, track_total_hits: false, timeout: `${API_TIMEOUT_MS}ms`,
      query: { bool: { filter: [
        { term: { "partnerId.keyword": "global" } }, { term: { "chainId.keyword": String(chainId) } },
        { term: { "eventType.keyword": "account_summary" } }, { term: { "status.keyword": "snapshot" } },
        { range: { timestamp: { gte: Math.max(start, min), lte: end } } },
      ] } },
      aggs: { periods: { date_histogram: { ...histogram, extended_bounds: { min: start, max: end } }, aggs: {
        wallets: { filters: { filters }, aggs: {
          latest: { top_metrics: { metrics: { field: notional, missing: -1 }, sort: { timestamp: "desc" } } },
        } },
      } } },
    };
    const result = record(await searchPerpsAnalytics("orbs-perps2.*", query, "timed_out,_shards.failed,aggregations.periods.buckets.key,aggregations.periods.buckets.wallets.buckets.latest.top"));
    if (result.timed_out !== false || count(record(result._shards).failed)) throw new Error("Incomplete open interest search");
    const periods = intervalBuckets(record(result.aggregations).periods);
    if (periods.length !== Math.floor((end - start) / step) + 1) throw new Error("Incomplete open interest intervals");
    for (const [index, { bucket, timestamp }] of periods.entries()) {
      if (timestamp !== start + index * step) throw new Error("Unexpected open interest interval");
      const buckets = record(bucket.wallets).buckets;
      if (!Array.isArray(buckets) || buckets.length !== wallets.length) throw new Error("Incomplete wallet buckets");
      let observed = 0;
      let micros = 0;
      for (const entry of buckets) {
        const top = record(record(entry).latest).top;
        if (!Array.isArray(top)) throw new Error("Invalid open interest snapshot");
        if (!top.length) continue;
        const amount = record(record(top[0]).metrics)[notional];
        if (amount === -1) continue;
        micros += count(amount);
        observed++;
      }
      const expected = wallets.filter(wallet => wallet.linkedAt <= Math.min(end, timestamp + step - 1)).length;
      points.push({ timestamp, value: observed === expected ? count(micros) / 1_000_000 : null });
    }
  }
  return points;
}
