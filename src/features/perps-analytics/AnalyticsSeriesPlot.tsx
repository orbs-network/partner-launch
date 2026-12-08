import { Area, Bar, BarStack, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AnalyticsLegend } from "@/components/AnalyticsLegend";
import type { ChartType } from "@/components/AnalyticsChartTools";

export interface PlotSeries { key: string; name: string; secondary?: boolean }
interface Props {
  rows: { timestamp: number }[];
  series: PlotSeries[];
  type: ChartType;
  hourly?: boolean;
  unit: string;
  secondaryUnit?: string;
  percent?: boolean;
  stacked?: boolean;
}
const colors = ["var(--friendly-mint)", "var(--link)", "var(--friendly-lilac)", "var(--status-danger)", "var(--secondary-text)", "var(--muted)"];
const color = (series: PlotSeries, index: number) => series.secondary ? "var(--warning-text)" : colors[index % colors.length];
const tick = { fill: "var(--muted)", fontSize: 11 };
const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });
const day = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const hour = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" });
const full = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export function AnalyticsSeriesPlot({ rows, series, type, hourly, unit, secondaryUnit, percent, stacked }: Props) {
  const date = hourly ? hour : day;
  const axis = { width: "auto" as const, tick, axisLine: false, tickLine: false, allowDecimals: false };
  const marks = series.map((s, i) => {
    const props = { name: s.name, dataKey: s.key, yAxisId: s.secondary ? "line" : "bars", isAnimationActive: false };
    if (s.secondary || type === "Line") return <Line key={s.key} {...props} stroke={color(s,i)} strokeWidth={2.5} dot={rows.length === 1} type="linear" />;
    if (type === "Area") return <Area key={s.key} {...props} stackId={stacked ? "tokens" : undefined} stroke={color(s,i)} fill={color(s,i)} fillOpacity={0.4} />;
    return <Bar key={s.key} {...props} fill={color(s,i)} maxBarSize={44} radius={stacked ? 0 : [6, 6, 0, 0]} />;
  });
  return <>
    {(series.length > 1 || secondaryUnit) && <AnalyticsLegend items={series.map((s, i) => ({ ...s, color: color(s, i) }))} />}
    <div className="mt-1 mb-2 flex justify-between gap-2 text-xs text-(--muted)"><span>{unit}</span><span>{secondaryUnit}</span></div>
    <div className="relative min-h-52 min-w-0 flex-1">
      <ResponsiveContainer className="absolute inset-0" width="100%" height="100%" minWidth={0} initialDimension={{ width: 520, height: 280 }}>
        <ComposedChart accessibilityLayer data={rows} margin={{ top: 6, left: 5, right: 5, bottom: 0 }}>
          <CartesianGrid yAxisId="bars" vertical={false} stroke="var(--edge)" strokeDasharray="3 5" />
          <XAxis dataKey="timestamp" tick={tick} minTickGap={32} tickFormatter={t => date.format(t)} axisLine={false} tickLine={false} />
          <YAxis {...axis} yAxisId="bars" tickFormatter={v => percent ? v + "%" : compact.format(v)} domain={percent ? [0, 100] : [0, "auto"]} />
          {secondaryUnit && <YAxis {...axis} yAxisId="line" orientation="right" tickFormatter={v => compact.format(v)} />}
          <Tooltip labelFormatter={v => full.format(Number(v)) + " UTC"} cursor={{ fill: "var(--primary-soft)" }}
            contentStyle={{ background: "var(--surface)", border: "1px solid var(--edge)", fontSize: 13 }}
            formatter={(v, name) => [Number(v).toLocaleString(undefined, { maximumFractionDigits: 1 }) + (percent && series.some(s => s.name === name && !s.secondary) ? "%" : ""), name]} />
          {stacked && type === "Bar" ? <BarStack radius={[6, 6, 0, 0]}>{marks}</BarStack> : marks}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  </>;
}
