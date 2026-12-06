import { useId, type ReactNode } from "react";

export const analyticsPanel = "min-w-0 overflow-hidden rounded-xl border border-(--edge) bg-(--surface) p-4 sm:p-5";
export const analyticsColumns = "grid min-w-0 gap-4 md:grid-cols-2";
export const analyticsValue = "m-0 text-[clamp(1.6rem,3vw,2.15rem)] leading-tight font-semibold tracking-[-0.045em] tabular-nums wrap-anywhere";

export function AnalyticsSection({ title, detail, children }: { title: string; detail?: string; children: ReactNode }) {
  const id = useId();
  return <section aria-labelledby={id} className="grid min-w-0 gap-3">
    <div className="flex items-center gap-3 text-[13px] text-(--muted)">
      <h2 id={id} className="text-[13px] font-medium">{title}</h2>
      <span aria-hidden="true" className="h-px min-w-4 flex-1 bg-(--edge)" />
      {detail && <span className="text-right">{detail}</span>}
    </div>
    {children}
  </section>;
}

export function AnalyticsStrip({ metrics }: { metrics: [string, ReactNode][] }) {
  return <dl className="m-0 grid grid-cols-2 gap-y-5 py-2 sm:grid-cols-4">
    {metrics.map(([label, value]) => <div key={label} className="min-w-0 border-(--edge) px-4 even:border-l sm:border-l sm:nth-[4n+1]:border-l-0">
      <dt className="text-[13px] text-(--muted)">{label}</dt>
      <dd className="m-0 mt-1 text-xl font-semibold tracking-tight tabular-nums wrap-anywhere">{value}</dd>
    </div>)}
  </dl>;
}
