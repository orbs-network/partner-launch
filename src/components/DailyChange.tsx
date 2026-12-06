const percent = new Intl.NumberFormat(undefined, { style: "percent", signDisplay: "exceptZero", minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function DailyChange({ current, prior }: { current?: number | null; prior?: number | null }) {
  const change = current != null && prior != null && prior > 0 ? (current - prior) / prior : null;
  const color = change == null || change === 0 ? undefined : change > 0 ? "text-(--friendly-mint)" : "text-(--status-danger)";
  return <div className="tabular-nums">24h{" "}
    <strong className={color}>{change == null ? <span aria-label="24-hour change unavailable">—</span> : percent.format(change)}</strong>
  </div>;
}
