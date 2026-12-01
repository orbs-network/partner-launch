export type Activity = {
  volume: number; trades: number; traders: number; average: number | null;
  deposits: number; withdrawals: number; liquidations: number;
  markets: { symbol: string; volume: number; trades: number; traders: number }[];
};
export type Platform = { accounts: number | null; activeAccounts: number | null; positions: number | null; equity: number | null; available: number | null; margin: number | null };

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid analytics response");
  return value as Record<string, unknown>;
}
function count(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new Error("Invalid analytics value");
  return value;
}
function numberFrom(record: Record<string, unknown>, key: string, scale = 1): number | null {
  return record[key] == null ? null : count(record[key]) / scale;
}
function bucketAmount(bucket: unknown): number { return count(object(object(bucket).amount).value) / 1_000_000; }

const emptyActivity: Activity = { volume: 0, trades: 0, traders: 0, average: null, deposits: 0, withdrawals: 0, liquidations: 0, markets: [] };

export function parseActivity(value: unknown): Activity {
  const period = object(value);
  // No recorded events in the period is a real zero, not missing data.
  if (count(period.doc_count) === 0) return emptyActivity;
  const trades = object(period.trades);
  const tradeCount = count(trades.doc_count);
  const volume = bucketAmount(trades);
  const marketData = object(trades.markets);
  if (!Array.isArray(marketData.buckets)) throw new Error("Invalid markets");
  const markets = marketData.buckets.map(entry => {
    const market = object(entry);
    if (typeof market.key !== "string") throw new Error("Invalid market");
    return { symbol: market.key, volume: bucketAmount(market), trades: count(market.doc_count), traders: count(object(market.users).value) };
  });
  return { volume, trades: tradeCount, traders: count(object(trades.users).value), average: tradeCount ? volume / tradeCount : null,
    deposits: bucketAmount(period.deposits), withdrawals: bucketAmount(period.withdrawals), liquidations: count(object(period.liquidations).doc_count), markets };
}

export function parsePlatform(source: Record<string, unknown>): Platform {
  return { accounts: numberFrom(source, "userCount"), activeAccounts: numberFrom(source, "activeUserCount"), positions: numberFrom(source, "openPositionCount"),
    equity: numberFrom(source, "totalEquityMicros", 1_000_000), available: numberFrom(source, "availableBalanceMicros", 1_000_000), margin: numberFrom(source, "marginUsedMicros", 1_000_000) };
}
