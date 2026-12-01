import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { SpotOrder } from "./api";

const shortDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const hour = new Intl.DateTimeFormat(undefined, { hour: "numeric", hour12: false, timeZone: "UTC" });
const fullHour = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" });

/** Round the axis top to a readable value (49 → 50, 132 → 150) so ticks land on round numbers. */
function niceMaximum(maximum: number) {
  if (maximum <= 2) return 2;
  const half = 10 ** Math.floor(Math.log10(maximum)) / 2;
  return Math.ceil(maximum / half) * half;
}

/** Submission dates are grouped in UTC. */
export function SpotOrderActivity({ orders, days: rangeDays, rangeLabel, asOf }: { orders: SpotOrder[]; days: number; rangeLabel: string; asOf: number }) {
  const hourly = rangeDays === 1;
  const bucketSize = hourly ? 3_600_000 : 86_400_000;
  const bucketCount = hourly ? 24 : rangeDays;
  const currentBucket = Math.floor(asOf / bucketSize) * bucketSize;
  // The rolling range includes part of its first and last UTC bucket.
  const days = Array.from({ length: bucketCount + 1 }, (_, index) => {
    const timestamp = currentBucket - (bucketCount - index) * bucketSize;
    return { timestamp, count: 0 };
  });
  const counts = new Map(days.map(day => [day.timestamp, day]));
  for (const order of orders) {
    const day = counts.get(Math.floor(Date.parse(order.timestamp) / bucketSize) * bucketSize);
    if (day) day.count += 1;
  }
  const period = rangeLabel.replace(/^Past /, "").toLowerCase();
  const grouping = hourly ? "Hourly" : "Daily";
  return <section aria-labelledby="spot-activity-title" className="min-w-0 rounded-[20px] border border-(--edge) bg-(--surface) p-5 sm:p-6">
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"><h2 id="spot-activity-title" className="text-base font-semibold tracking-[-0.2px]">{grouping} orders</h2><p className="text-[13px] text-(--muted)">{rangeLabel} · UTC</p></div>
    <div className="mt-5 min-w-0" aria-label={`${grouping} submitted orders, past ${period} in UTC`}>
      <ResponsiveContainer width="100%" height={220} minWidth={0} initialDimension={{ width: 480, height: 220 }}>
        <BarChart accessibilityLayer data={days} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="35%">
          <CartesianGrid vertical={false} stroke="var(--edge)" strokeDasharray="3 4" />
          <XAxis dataKey="timestamp" axisLine={false} tickLine={false} tickMargin={12} interval="preserveStartEnd" minTickGap={35} tickFormatter={value => (hourly ? hour : shortDate).format(new Date(Number(value)))} tick={{ fill: "var(--muted)", fontSize: 11 }} />
          <YAxis allowDecimals={false} axisLine={false} tickLine={false} width={30} tickCount={4} domain={[0, niceMaximum]} tick={{ fill: "var(--muted)", fontSize: 11 }} />
          <Tooltip cursor={{ fill: "var(--primary-soft)", opacity: 0.55 }} contentStyle={{ background: "var(--surface)", border: "1px solid var(--edge)", borderRadius: 12, color: "var(--text)", fontSize: 12 }} labelFormatter={value => `${(hourly ? fullHour : fullDate).format(new Date(Number(value)))} · UTC`} formatter={value => [new Intl.NumberFormat().format(Number(value)), "Orders"]} />
          <Bar dataKey="count" name="Orders" fill="var(--link)" maxBarSize={38} radius={[6, 6, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
      <table className="sr-only"><caption>{grouping} submitted orders, UTC</caption><thead><tr><th scope="col">Date</th><th scope="col">Orders</th></tr></thead><tbody>{days.map(day => <tr key={day.timestamp}><th scope="row">{(hourly ? fullHour : fullDate).format(new Date(day.timestamp))}</th><td>{day.count}</td></tr>)}</tbody></table>
    </div>
  </section>;
}
