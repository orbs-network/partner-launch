import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CurrencyValue } from "./CurrencyValue";
import type { Activity } from "./analytics-details";

const colors = ["var(--friendly-mint)", "var(--link)", "var(--friendly-lilac)", "var(--warning-text)", "var(--muted)"];
const compact = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", notation: "compact" });
const usd = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" });
const day = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const hour = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" });

export function MarketVolume({ activity, hourly }: { activity: Activity; hourly: boolean }) {
  const [hidden, setHidden] = useState<string[]>([]);
  const rows = new Map<number, Record<string, number>>();
  activity.markets.forEach((market, index) => {
    for (const point of market.intervals ?? []) {
      const row = rows.get(point.timestamp) ?? { timestamp: point.timestamp };
      row["market" + index] = point.value;
      rows.set(point.timestamp, row);
    }
  });
  const data = [...rows.values()].sort((a, b) => a.timestamp - b.timestamp);
  return <>
    {data.length > 0 && <>
      <div role="group" aria-label="Markets shown in chart" className="my-2 flex flex-wrap gap-x-2">
        {activity.markets.map(({ symbol }, i) => <button type="button" key={symbol} aria-pressed={!hidden.includes(symbol)}
          onClick={() => setHidden(prev => prev.includes(symbol) ? prev.filter(s => s !== symbol) : [...prev, symbol])}
          className="flex min-h-11 items-center gap-1.5 rounded-md border-0 bg-transparent px-2 text-[13px] font-medium aria-pressed:text-(--text) aria-[pressed=false]:text-(--muted) focus-visible:outline-2 focus-visible:outline-(--focus-ring)">
          <span aria-hidden="true" className="size-2.5 rounded-sm border" style={{ borderColor: colors[i], background: hidden.includes(symbol) ? "transparent" : colors[i] }} />{symbol}
        </button>)}
      </div>
      {activity.markets.every(m => hidden.includes(m.symbol)) ? <p role="status" className="grid h-44 place-items-center text-sm text-(--muted)">Select a market to show its volume.</p> :
        <ResponsiveContainer width="100%" height={176} minWidth={0} initialDimension={{ width: 480, height: 176 }}>
          <BarChart data={data} accessibilityLayer barCategoryGap="10%" margin={{ top: 5, right: 6, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--edge)" />
            <XAxis dataKey="timestamp" tickFormatter={n => (hourly ? hour : day).format(Number(n))} minTickGap={32} axisLine={false} tickLine={false} tick={{ fill: "var(--muted)", fontSize: 11 }} />
            <YAxis width={55} tickFormatter={n => compact.format(n)} axisLine={false} tickLine={false} tick={{ fill: "var(--muted)", fontSize: 11 }} />
            <Tooltip labelFormatter={n => (hourly ? hour : day).format(Number(n)) + " UTC"} formatter={v => usd.format(Number(v))} cursor={{ fill: "var(--primary-soft)" }} contentStyle={{ background: "var(--surface)", border: "1px solid var(--edge)", fontSize: 13 }} />
            {activity.markets.map((m,i) => <Bar key={m.symbol} hide={hidden.includes(m.symbol)} name={m.symbol} stackId="volume" dataKey={"market"+i} fill={colors[i]} isAnimationActive={false} />)}
          </BarChart>
        </ResponsiveContainer>}
    </>}
    {activity.markets.length ? <table className="mt-4 w-full border-collapse text-right text-[13px] tabular-nums">
      <caption className="sr-only">Market totals for the selected period</caption>
      <thead className="text-(--muted)"><tr>{["Market", "Volume", "Share", "Trades", "Est. traders"].map(label => <th key={label} scope="col" className="pb-2 font-medium first:text-left">{label}</th>)}</tr></thead>
      <tbody>{activity.markets.map(m => <tr key={m.symbol} className="border-t border-(--edge)"><th scope="row" className="py-2 text-left wrap-anywhere">{m.symbol}</th><td><CurrencyValue amount={m.volume} /></td><td>{(activity.volume ? m.volume / activity.volume * 100 : 0).toFixed(1)}%</td><td>{m.trades.toLocaleString()}</td><td>{m.traders.toLocaleString()}</td></tr>)}</tbody>
    </table> : <p role="status" className="py-5 text-sm text-(--muted)">{activity.trades ? "No market breakdown available." : "No trades in this period."}</p>}
  </>;
}
