import { bucketDollars, count, intervalBuckets, record as object } from "./history.js";

import { bucketFees, type RecordedFees } from "./trading-fees.js";

export type Activity = {
  volume: number; trades: number; traders: number; average: number | null;
  deposits: number; withdrawals: number; liquidations: number;
  intervals: { timestamp: number; value: number; trades?: number; fees?: RecordedFees }[];
  tradeMarkets?: { symbol: string; intervals: { timestamp: number; trades: number }[] }[];
  flows?: { timestamp: number; value: number }[];
  markets: { symbol: string; volume: number; trades: number; traders: number; intervals?: { timestamp: number; value: number }[] }[];
};
export type Platform = { accounts: number | null; activeAccounts: number | null; positions: number | null; equity: number | null; available: number | null; margin: number | null };

function numberFrom(record: Record<string, unknown>, key: string, scale = 1): number | null {
  return record[key] == null ? null : count(record[key]) / scale;
}
const emptyActivity: Activity = { volume: 0, trades: 0, traders: 0, average: null, deposits: 0, withdrawals: 0, liquidations: 0, intervals: [], markets: [] };

export function parseActivity(value: unknown): Activity {
  const period = object(value);
  // No recorded events in the period is a real zero, not missing data.
  if (count(period.doc_count) === 0) return emptyActivity;
  const trades = object(period.trades);
  const tradeCount = count(trades.doc_count);
  const volume = bucketDollars(trades);
  const intervals = intervalBuckets(trades.intervals).map(({ bucket, timestamp }) => ({
    timestamp, value: bucketDollars(bucket), trades: count(bucket.doc_count), fees: bucketFees(bucket.fees, count(bucket.doc_count)),
  }));
  const flows = intervalBuckets(period.flows).map(({ bucket, timestamp }) => ({
    timestamp, value: bucketDollars(bucket.deposits) - bucketDollars(bucket.withdrawals),
  }));
  const marketData = object(trades.markets);
  if (!Array.isArray(marketData.buckets)) throw new Error("Invalid markets");
  const markets = marketData.buckets.map(entry => {
    const market = object(entry);
    if (typeof market.key !== "string") throw new Error("Invalid market");
    const intervals = intervalBuckets(market.intervals).map(({ bucket, timestamp }) => ({ timestamp, value: bucketDollars(bucket) }));
    return { symbol: market.key, intervals, volume: bucketDollars(market), trades: count(market.doc_count), traders: count(object(market.users).value) };
  });
  const ranked = trades.tradeMarkets == null ? undefined : object(trades.tradeMarkets);
  if (ranked && !Array.isArray(ranked.buckets)) throw new Error("Invalid trade market counts");
  const tradeMarkets = ranked?.doc_count_error_upper_bound === 0 && Array.isArray(ranked.buckets) ? ranked.buckets.map(entry => {
    const market = object(entry);
    if (typeof market.key !== "string" || !market.key) throw new Error("Invalid trade market");
    return { symbol: market.key, intervals: intervalBuckets(market.intervals).map(({ bucket, timestamp }) => ({ timestamp, trades: count(bucket.doc_count) })) };
  }) : undefined;
  return { volume, intervals, flows, tradeMarkets, trades: tradeCount, traders: count(object(trades.users).value), average: tradeCount ? volume / tradeCount : null,
    deposits: bucketDollars(period.deposits), withdrawals: bucketDollars(period.withdrawals), liquidations: count(object(period.liquidations).doc_count), markets };
}

export function parsePlatform(source: Record<string, unknown>): Platform {
  return { accounts: numberFrom(source, "userCount"), activeAccounts: numberFrom(source, "activeUserCount"), positions: numberFrom(source, "openPositionCount"),
    equity: numberFrom(source, "totalEquityMicros", 1_000_000), available: numberFrom(source, "availableBalanceMicros", 1_000_000), margin: numberFrom(source, "marginUsedMicros", 1_000_000) };
}
