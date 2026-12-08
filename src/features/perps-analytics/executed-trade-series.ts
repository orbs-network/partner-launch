import type { Activity } from "./analytics-details";
import { marketToken } from "../../lib/market-token";

export function executedTradeSeries(activity: Activity) {
  const rows = activity.intervals.map(p => ({ timestamp: p.timestamp, trades: p.trades, cumulative: 0, counts: {} as Record<string, number> }));
  if (rows.some(p => p.trades == null)) return { rows: [], series: [] };
  let running = 0;
  for (const row of rows) row.cumulative = running += row.trades!;
  if (running !== activity.trades) return { rows: [], series: [] };

  const periods = new Map(rows.map(row => [row.timestamp, row]));
  const tokens = new Map<string, string>();
  const fallback = () => ({ rows, series: [{ key: "trades", name: "All trades" }] });
  if (!activity.tradeMarkets?.length) return fallback();
  for (const market of activity.tradeMarkets) {
    const token = marketToken(market.symbol);
    const key = tokens.get(token) ?? "token" + tokens.size;
    tokens.set(token, key);
    for (const point of market.intervals) {
      const row = periods.get(point.timestamp);
      if (!row) return fallback();
      row.counts[key] = (row.counts[key] ?? 0) + point.trades;
    }
  }
  let hasOthers = false;
  for (const row of rows) {
    let attributed = 0;
    for (const key of tokens.values()) attributed += row.counts[key] ??= 0;
    const remainder = row.trades! - attributed;
    if (remainder < 0) return fallback();
    row.counts.other = remainder;
    if (remainder > 0) hasOthers = true;
  }
  const series = Array.from(tokens, ([name, key]) => ({ name, key: "counts." + key }));
  if (hasOthers) series.push({ name: "Others", key: "counts.other" });
  return { rows, series };
}
