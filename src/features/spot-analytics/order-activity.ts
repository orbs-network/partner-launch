import type { analyticsWindow } from "../../lib/analytics-range";
import type { SpotOrder } from "./api";
import { countSpotStatuses, spotOrderStatus } from "./order-status";

export function summarizeOrders(orders: SpotOrder[], { start, end, days }: ReturnType<typeof analyticsWindow>) {
  const hourly = days === 1;
  const step = hourly ? 3_600_000 : 86_400_000;
  const last = Math.floor(end / step);
  const first = Math.floor(start / step);
  const buckets = Array.from({ length: last - first + 1 }, (_, i) => ({
    timestamp: (i + first) * step, orders: 0, completed: 0, failed: 0, priced: 0, usd: 0,
  }));
  const chains = new Map<number, number>();
  const counts = countSpotStatuses(orders);
  let priced = 0, placedValue = 0;
  for (const order of orders) {
    const bucket = buckets[Math.floor(Date.parse(order.timestamp) / step) - first];
    if (!bucket) continue;
    chains.set(order.chainId, (chains.get(order.chainId) ?? 0) + 1);
    bucket.orders++;
    const status = spotOrderStatus(order);
    if (status === "completed" || status === "failed") bucket[status]++;
    if (order.orderValueUsd !== null) {
      bucket.usd += order.orderValueUsd;
      bucket.priced++;
      priced++;
      placedValue += order.orderValueUsd;
    }
  }
  return { buckets, counts, chains: [...chains].sort((a,b) => b[1] - a[1]), priced, placedValue, total: orders.length, hourly };
}
export type OrderActivity = ReturnType<typeof summarizeOrders>;
