import { QueryRefreshButton } from "@/components/QueryRefreshButton";
import { Table } from "@/components/ui/table";
import { ChartHelp } from "@/components/ChartHelp";
import { analyticsPanel, analyticsValue } from "@/components/AnalyticsPanels";
import { FullscreenChart } from "@/components/FullscreenChart";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/ui/card";
import type { AnalyticsPoint, MetricDataKey } from "../reference";
import { formatDay, formatMetricValue, hasMetricChartData, isCurrencyMetric, metricChartDomain } from "../reference";

export interface ChartMetric {
  key: MetricDataKey;
  label: string;
  caption: string;
  kind: "bar" | "line";
}

function MetricPlot({ data, metric, fullscreen = false }: { data: AnalyticsPoint[]; metric: ChartMetric; fullscreen?: boolean }) {
  if (!hasMetricChartData(data, metric.key)) {
    return <div className="grid place-items-center text-center text-sm text-(--muted)" style={{ minHeight: fullscreen ? "50dvh" : 240 }} role="status">0 {metric.label.toLowerCase()}</div>;
  }
  const domain = metricChartDomain(data, metric.key, metric.kind === "line");
  const axisSpan = domain[1] - domain[0];
  const axes = (
    <>
      <CartesianGrid stroke="var(--edge)" vertical={false} />
      <XAxis dataKey="date" axisLine={false} tickLine={false} tickMargin={10} minTickGap={30} interval="preserveStartEnd" tickFormatter={formatDay} tick={{ fill: "var(--muted)", fontSize: 10 }} />
      <YAxis allowDecimals={isCurrencyMetric(metric.key)} axisLine={false} tickLine={false} domain={domain} tickCount={5} width={64} tickFormatter={(value) => formatMetricValue(metric.key, Number(value), axisSpan)} tick={{ fill: "var(--muted)", fontSize: 10 }} />
      <Tooltip
        contentStyle={{ background: "var(--surface)", border: "1px solid var(--edge)", borderRadius: 12, color: "var(--text)", fontSize: 12 }}
        labelFormatter={(date) => `${formatDay(String(date))} UTC`}
        formatter={(value) => [formatMetricValue(metric.key, Number(value)), metric.label]}
        cursor={metric.kind === "line" ? { stroke: "var(--muted)", strokeDasharray: "3 3" } : { fill: "var(--primary-soft)" }}
      />
    </>
  );
  const margin = { top: 10, right: 12, bottom: 8, left: 0 };
  return (
    <div className={fullscreen ? "relative min-h-48 min-w-0 flex-1" : "min-w-0"} aria-label={`${metric.label} by ${data.some((point) => point.date.includes("T")) ? "hour" : "day"}, UTC`}>
      <ResponsiveContainer className={fullscreen ? "absolute inset-0" : undefined} width="100%" height={fullscreen ? "100%" : 240} minWidth={0} initialDimension={{ width: 480, height: 240 }}>
        {metric.kind === "line" ? (
          <LineChart accessibilityLayer data={data} margin={margin}>
            {axes}
            <Line dataKey={metric.key} stroke="var(--link)" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} type="monotone" isAnimationActive={false} />
          </LineChart>
        ) : (
          <BarChart accessibilityLayer data={data} margin={margin}>
            {axes}
            <Bar dataKey={metric.key} fill="var(--link)" fillOpacity={0.9} maxBarSize={26} radius={[6, 6, 0, 0]} isAnimationActive={false} />
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

export function MetricChart({ data, metric, headline, refreshScope }: { data: AnalyticsPoint[]; metric: ChartMetric; headline?: string; refreshScope: readonly unknown[] }) {
  return (
    <Card className={`${analyticsPanel} shadow-none`}>
      <div className="mb-2 flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center"><h2 className="text-sm font-medium">{metric.label}</h2><ChartHelp title={metric.label} caption={metric.caption} /></div>
          {headline && <p className={analyticsValue}>{headline}</p>}
        </div>
        <FullscreenChart title={metric.label} description={metric.caption} caption={metric.caption}
          controls={<QueryRefreshButton scope={refreshScope} label={`Refresh ${metric.label.toLowerCase()}`} />}>
          <MetricPlot data={data} metric={metric} fullscreen />
          <details className="mt-3 text-xs">
            <summary className="cursor-pointer rounded-sm text-(--link)">View chart data</summary>
            <Table containerClassName="mt-3 max-h-64 overflow-auto rounded-xl border border-(--edge)" className="text-left">
              <caption className="sr-only">{metric.label} values by interval, UTC</caption>
              <thead className="sticky top-0 bg-(--surface)"><tr><th scope="col" className="px-3 py-2 font-medium">Date (UTC)</th><th scope="col" className="px-3 py-2 text-right font-medium">{metric.label}</th></tr></thead>
              <tbody>{data.map((point) => <tr key={point.date} className="border-t border-(--edge)"><th scope="row" className="px-3 py-2 font-normal">{formatDay(point.date)}</th><td className="px-3 py-2 text-right tabular-nums">{point[metric.key].toLocaleString("en-US", { maximumFractionDigits: 6 })}</td></tr>)}</tbody>
            </Table>
          </details>
        </FullscreenChart>
      </div>
      <MetricPlot data={data} metric={metric} />
    </Card>
  );
}
