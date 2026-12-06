import { API_TIMEOUT_MS } from "../../config/api-timeout.js";
import { count, record, type HistoryPoint } from "./history.js";
import { analyticsWindow, type AnalyticsRange } from "../../lib/analytics-range.js";

const day = 86_400_000;

export function lastInterestInterval(history: HistoryPoint[], now: number, range: AnalyticsRange) {
  const window = analyticsWindow(range, now);
  const step = window.days === 1 ? day / 24 : day;
  for (let i = history.length - 1; i >= 0; i--) {
    const point = history[i];
    if (point.value !== null) return { ...point, end: Math.min(window.end, point.timestamp + step - 1), trailingGap: i < history.length - 1 };
  }
}

/** Last observed notional per eligible contributor in the day ending 24 hours before the headline. */
export async function readInterest24hAgo(search: (query: object) => Promise<unknown>, asOf: number,
  scope: { partnerId: string; chainIds: string[] }, referrals?: { address: string; linkedAt: number }[]): Promise<number | null> {
  const cutoff = asOf - day;
  const field = referrals ? "totalPositionUsdNotionalMicros" : "grossOpenInterestMicros";
  const filters = referrals ? referrals.filter(wallet => wallet.linkedAt <= cutoff).map(({ address, linkedAt }) => ({
    bool: { filter: [
      { term: { "user.keyword": { value: address.toLowerCase(), case_insensitive: true } } },
      { range: { timestamp: { gte: linkedAt } } },
    ] },
  })) : scope.chainIds.map(id => ({ term: { "chainId.keyword": id } }));
  if (!filters.length) return referrals ? 0 : null;
  const result = record(await search({
    size: 0, track_total_hits: false, timeout: `${API_TIMEOUT_MS}ms`,
    query: { bool: { filter: [
      { term: { "partnerId.keyword": scope.partnerId } }, { terms: { "chainId.keyword": scope.chainIds } },
      { term: { "eventType.keyword": referrals ? "account_summary" : "platform_summary" } }, { term: { "status.keyword": "snapshot" } },
      { range: { timestamp: { gt: cutoff - day, lte: cutoff } } },
    ] } },
    aggs: { contributors: { filters: { filters }, aggs: {
      latest: { top_metrics: { metrics: { field, missing: -1 }, sort: { timestamp: "desc" } } },
    } } },
  }));
  if (result.timed_out !== false || record(result._shards).failed !== 0) throw new Error("Incomplete open interest comparison");
  const rows = record(record(result.aggregations).contributors).buckets;
  if (!Array.isArray(rows) || rows.length !== filters.length) throw new Error("Invalid open interest comparison");
  let micros = 0;
  for (const row of rows) {
    const top = record(record(row).latest).top;
    if (!Array.isArray(top) || !top.length) return null;
    const value = record(record(top[0]).metrics)[field];
    if (value === -1) return null;
    micros += count(value);
  }
  return count(micros) / 1_000_000;
}
