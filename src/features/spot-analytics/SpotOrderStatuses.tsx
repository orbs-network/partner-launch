import type { SpotOrderStatus } from "./order-status";

const statuses: { key: SpotOrderStatus; label: string; color: string }[] = [
  { key: "completed", label: "Completed", color: "var(--friendly-mint)" },
  { key: "partial", label: "Partially completed", color: "var(--progress-done)" },
  { key: "open", label: "Open", color: "var(--link)" },
  { key: "cancelled", label: "Cancelled", color: "var(--muted)" },
  { key: "expired", label: "Expired", color: "var(--warning-text)" },
  { key: "failed", label: "Failed", color: "var(--status-danger)" },
  { key: "other", label: "Other", color: "var(--progress-track)" },
];
const integer = new Intl.NumberFormat();
const percent = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 });

/** One stacked bar for the period's outcomes; the legend carries the exact counts so color is never the only cue. */
export function SpotOrderStatuses({ counts, total }: { counts: Record<SpotOrderStatus, number>; total: number }) {
  const shown = statuses.filter(item => counts[item.key] > 0 || (item.key !== "other" && item.key !== "partial"));
  return <>
    <div className="mt-4 flex h-2 overflow-hidden rounded-sm bg-(--primary-soft)" aria-hidden="true">
      {total > 0 ? shown.map(({ key, color }) => counts[key] > 0 ? <span key={key} className="h-full border-r-2 border-(--surface) last:border-r-0" style={{ width: `${(counts[key] / total) * 100}%`, background: color }} /> : null) : null}
    </div>
    <dl className="m-0 mt-4 grid grid-cols-2 gap-x-3 gap-y-3">
      {shown.map(({ key, label, color }) => <div key={key} className="flex min-w-0 items-start gap-2.5">
        <span className="mt-1 size-2.5 shrink-0 rounded-full" style={{ background: color }} aria-hidden="true" />
        <div className="min-w-0"><dt className="text-[13px] text-(--muted)">{label}</dt><dd className="m-0 mt-0.5 text-sm font-semibold tabular-nums text-(--text)">{integer.format(counts[key])}{total > 0 ? <span className="ml-1.5 font-normal text-(--muted)">{percent.format(counts[key] / total)}</span> : null}</dd></div>
      </div>)}
    </dl>
  </>;
}
