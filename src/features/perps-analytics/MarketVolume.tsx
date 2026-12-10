import { AnalyticsLegend } from "@/components/AnalyticsLegend";
import { Bar, BarChart, BarStack, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { marketToken } from "../../lib/market-token";
import type { Activity } from "./analytics-details";

const colors = ["var(--friendly-mint)", "var(--link)", "var(--friendly-lilac)", "var(--warning-text)", "var(--muted)"];
const compact = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", notation: "compact" });
const usd = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" });
const day = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const hour = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" });

export function MarketVolume({ activity, hourly }: { activity: Activity; hourly: boolean }) {
  const markets = [...activity.markets].sort((a, b) => b.volume - a.volume).slice(0, 5);
  const rows = new Map<number, Record<string, number>>();
  markets.forEach((market, index) => {
    for (const point of market.intervals ?? []) {
      const row = rows.get(point.timestamp) ?? { timestamp: point.timestamp };
      row["market" + index] = point.value;
      rows.set(point.timestamp, row);
    }
  });
  const data = [...rows.values()].sort((a, b) => a.timestamp - b.timestamp);
  if (!data.length) return <p role="status" className="py-5 text-sm text-(--muted)">
    {activity.trades ? "No market volume history available." : "No trades in this period."}
  </p>;
  return <>
    <AnalyticsLegend items={markets.map(({ symbol }, i) => ({ key: symbol, name: marketToken(symbol), color: colors[i] }))} />
    <div className="relative min-h-44 min-w-0 flex-1">
      <ResponsiveContainer className="absolute inset-0" width="100%" height="100%" minWidth={0} initialDimension={{ width: 480, height: 176 }}>
        <BarChart data={data} accessibilityLayer barCategoryGap="10%" margin={{ top: 5, right: 6, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--edge)" />
          <XAxis dataKey="timestamp" tickFormatter={n => (hourly ? hour : day).format(Number(n))} minTickGap={32} axisLine={false} tickLine={false} tick={{ fill: "var(--muted)", fontSize: 11 }} />
          <YAxis width={55} tickFormatter={n => compact.format(n)} axisLine={false} tickLine={false} tick={{ fill: "var(--muted)", fontSize: 11 }} />
          <Tooltip labelFormatter={n => (hourly ? hour : day).format(Number(n)) + " UTC"} formatter={v => usd.format(Number(v))} cursor={{ fill: "var(--primary-soft)" }} contentStyle={{ background: "var(--surface)", border: "1px solid var(--edge)", fontSize: 13 }} />
          <BarStack radius={[6, 6, 0, 0]}>
            {markets.map((m,i) => <Bar key={m.symbol} name={marketToken(m.symbol)} dataKey={"market"+i} fill={colors[i]} isAnimationActive={false} />)}
          </BarStack>
        </BarChart>
      </ResponsiveContainer>
    </div>
  </>;
}
