import { useContext, useId, type ReactNode } from "react";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { FullscreenChartContext } from "./fullscreen-chart-context";
import { cn } from "@/lib/utils";
import { analyticsPanel, analyticsValue } from "./AnalyticsPanels";

export function TrendBody({ title, value, detail, points, format, warn, interactive = true }: {
  title: string; value: ReactNode; detail?: ReactNode; warn?: boolean; interactive?: boolean;
  points: { timestamp: number; value: number | null }[];
  format: (value: number) => string;
}) {
  const fullscreen = useContext(FullscreenChartContext);
  const showTooltip = interactive || fullscreen;
  const id = useId();
  const color = warn ? "var(--status-danger)" : "var(--friendly-mint)";
  return <>
    <div>
      <p className={analyticsValue}>{value}</p>
      {detail && <div className="mt-1 text-[13px] text-(--muted)">{detail}</div>}
    </div>
    <div className={cn(fullscreen ? "relative mt-4 min-h-40 flex-1" : ["-mx-4 sm:-mx-5", interactive ? "mt-2 h-14" : "mt-1 h-8"])} inert={!showTooltip} aria-hidden={!showTooltip} aria-label={`${title} over the selected period`}>
      {points.some(p => p.value !== null) && <ResponsiveContainer className={fullscreen ? "absolute inset-0" : undefined} width="100%" height="100%" minWidth={0} initialDimension={{ width: 180, height: 48 }}>
        <AreaChart accessibilityLayer={showTooltip} data={points} margin={{ top: 4, bottom: 0, left: 0, right: 0 }}>
          <defs><linearGradient id={id + "-fill"} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.34} /><stop offset="100%" stopColor={color} stopOpacity={0.02} /></linearGradient></defs>
          <XAxis dataKey="timestamp" hide={!fullscreen} minTickGap={36} tick={{ fill: "var(--muted)", fontSize: 11 }}
            tickFormatter={t => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" })} />
          <YAxis hide={!fullscreen} domain={["auto", "auto"]} width="auto" tickFormatter={format} tick={{ fill: "var(--muted)", fontSize: 11 }} />
          {showTooltip && <Tooltip allowEscapeViewBox={{ y: true }} contentStyle={{ background: "var(--surface)", border: "1px solid var(--edge)", fontSize: 12 }}
            labelFormatter={v => new Date(Number(v)).toLocaleString(undefined, { timeZone: "UTC", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) + " UTC"} formatter={v => [format(Number(v)), title]} />}
          <Area type="monotoneX" strokeLinecap="round" strokeLinejoin="round" dataKey="value" stroke={color} strokeWidth={1.6} fill={`url(#${id}-fill)`} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>}
    </div>
  </>;
}

export function AnalyticsTrend(props: Parameters<typeof TrendBody>[0]) {
  return <section aria-label={props.title} className={cn(analyticsPanel, "rounded-[14px]")}>
    <h3 className="text-sm text-(--secondary-text)">{props.title}</h3><TrendBody {...props} />
  </section>;
}

const changePercent = new Intl.NumberFormat(undefined, { style: "percent", signDisplay: "exceptZero", maximumFractionDigits: 1 });
export function PeriodChange({ current, previous, period }: { current: number; previous?: number; period: string }) {
  if (previous == null || previous === 0) return null;
  const change = (current - previous) / previous;
  return <span><strong className={cn("font-medium", change > 0 && "text-(--friendly-mint)", change < 0 && "text-(--status-danger)")}>{changePercent.format(change)}</strong> vs prior {period}</span>;
}
