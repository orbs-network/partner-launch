import { analyticsWindow } from "../../lib/analytics-range.js";
import { type PerpsAnalyticsRange } from "./range.js";

export function intervalHistogram(now: number, range: PerpsAnalyticsRange) {
  const { start, end, days } = analyticsWindow(range, now);
  return {
    field: "timestamp", fixed_interval: days === 1 ? "1h" : "1d", min_doc_count: 0,
    extended_bounds: { min: start, max: end },
  };
}

export type LifetimeStats = { trades: number; deposits: number; withdrawals: number };
export type PreviousPeriod = { volume: number; trades: number };
export type HistoryPoint = { timestamp: number; value: number | null };

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid analytics response");
  return value as Record<string, unknown>;
}

export function count(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new Error("Invalid analytics count");
  return value;
}

export function bucketDollars(value: unknown): number {
  return count(record(record(value).amount).value) / 1_000_000;
}

export function intervalBuckets(value: unknown) {
  const buckets = record(value).buckets;
  if (!Array.isArray(buckets) || buckets.length > 366) throw new Error("Invalid analytics intervals");
  return buckets.map(entry => {
    const bucket = record(entry);
    const timestamp = count(bucket.key);
    if (!Number.isFinite(new Date(timestamp).getTime())) throw new Error("Invalid interval date");
    return { bucket, timestamp };
  });
}

export type DailyTrades = { current: number; prior: number };

export function readComparisons(aggs: Record<string, unknown>) {
  const prior = record(aggs.previousPeriod);
  const trades = record(aggs.trades);
  const dailyTrades = trades.priorDay == null ? null : { current: count(record(trades.day).doc_count), prior: count(record(trades.priorDay).doc_count) };
  return {
    dailyTrades,
    previous: { trades: count(prior.doc_count), volume: bucketDollars(prior) },
    lifetime: { trades: count(record(aggs.trades).doc_count), deposits: bucketDollars(aggs.totalDeposits), withdrawals: bucketDollars(aggs.totalWithdrawals) },
  };
}
