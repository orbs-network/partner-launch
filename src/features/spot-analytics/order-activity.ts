import type { analyticsWindow } from "../../lib/analytics-range";
import type { SpotOrder } from "./api";
import { countSpotStatuses, spotOrderStatus, type SpotOrderStatus } from "./order-status";

export function summarizeOrders(orders: SpotOrder[], { start, end, days }: ReturnType<typeof analyticsWindow>) {
  const hourly = days === 1;
  const step = hourly ? 3_600_000 : 86_400_000;
  const last = Math.floor(end / step);
  const first = Math.floor(start / step);
  const buckets = Array.from({ length: last - first + 1 }, (_, i) => ({
    timestamp: (i + first) * step, orders: 0, priced: 0, usd: 0,
  }));
  const chains = new Map<number, { count: number; usd: number; priced: number }>();
  const counts = countSpotStatuses(orders);
  const valuesByStatus: Partial<Record<SpotOrderStatus, { usd: number; priced: number }>> = {};
  let priced = 0, placedValue = 0;
  for (const order of orders) {
    const bucket = buckets[Math.floor(Date.parse(order.timestamp) / step) - first];
    if (!bucket) continue;
    const chain = chains.get(order.chainId) ?? { count: 0, usd: 0, priced: 0 };
    chains.set(order.chainId, chain);
    chain.count++;
    bucket.orders++;
    if (order.orderValueUsd !== null) {
      const status = spotOrderStatus(order);
      const value = valuesByStatus[status] ??= { usd: 0, priced: 0 };
      value.usd += order.orderValueUsd;
      value.priced++;
      chain.usd += order.orderValueUsd;
      chain.priced++;
      bucket.usd += order.orderValueUsd;
      bucket.priced++;
      priced++;
      placedValue += order.orderValueUsd;
    }
  }
  const feeOrders = orders.filter(order => order.mayHaveFills).map(({ hash, chainId, adapter }) => ({ hash, chainId, adapter }));
  const rankedChains = [...chains].filter(([, chain]) => chain.usd > 0).sort(([, a], [, b]) => b.count - a.count);
  return { buckets, counts, valuesByStatus, feeOrders, chains: rankedChains, priced, placedValue, total: orders.length, hourly };
}
export type OrderActivity = ReturnType<typeof summarizeOrders>;
