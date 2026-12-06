import { useId, type ReactNode } from "react";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";
import { analyticsValue } from "./AnalyticsPanels";

export function TrendBody({ title, value, detail, points, format, warn, interactive = true }: {
  title: string; value: ReactNode; detail?: ReactNode; warn?: boolean; interactive?: boolean;
  points: { timestamp: number; value: number | null }[];
  format: (value: number) => string;
}) {
  const id = useId();
  const color = warn ? "var(--status-danger)" : "var(--friendly-mint)";
  return <>
    <div>
      <p className={analyticsValue}>{value}</p>
      {detail && <div className="mt-1 text-[13px] text-(--muted)">{detail}</div>}
    </div>
    <div className="-mx-4 mt-2 h-14 sm:-mx-5" inert={!interactive} aria-hidden={!interactive} aria-label={`${title} over the selected period`}>
      {points.some(p => p.value !== null) && <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 180, height: 48 }}>
        <AreaChart accessibilityLayer={interactive} data={points} margin={{ top: 4, bottom: 0, left: 0, right: 0 }}>
          <defs><linearGradient id={id + "-fill"} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.34} /><stop offset="100%" stopColor={color} stopOpacity={0.02} /></linearGradient></defs>
          <XAxis dataKey="timestamp" hide /><YAxis hide domain={["auto", "auto"]} />
          {interactive && <Tooltip allowEscapeViewBox={{ y: true }} contentStyle={{ background: "var(--surface)", border: "1px solid var(--edge)", fontSize: 12 }}
            labelFormatter={v => new Date(Number(v)).toLocaleString(undefined, { timeZone: "UTC", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) + " UTC"} formatter={v => [format(Number(v)), title]} />}
          <Area type="monotoneX" strokeLinecap="round" strokeLinejoin="round" dataKey="value" stroke={color} strokeWidth={1.6} fill={`url(#${id}-fill)`} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>}
    </div>
  </>;
}

export function AnalyticsTrend(props: Parameters<typeof TrendBody>[0]) {
  return <section aria-label={props.title} className="min-w-0 overflow-hidden rounded-[14px] border border-(--edge) bg-(--surface) p-4 sm:p-5">
    <h3 className="text-sm text-(--secondary-text)">{props.title}</h3><TrendBody {...props} />
  </section>;
}

const changePercent = new Intl.NumberFormat(undefined, { style: "percent", signDisplay: "exceptZero", maximumFractionDigits: 1 });
export function PeriodChange({ current, previous, period }: { current: number; previous?: number; period: string }) {
  if (previous == null || previous === 0) return null;
  const change = (current - previous) / previous;
  return <span><strong className={cn("font-medium", change > 0 && "text-(--friendly-mint)", change < 0 && "text-(--status-danger)")}>{changePercent.format(change)}</strong> vs prior {period}</span>;
}
