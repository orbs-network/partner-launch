const percent = new Intl.NumberFormat(undefined, { style: "percent", signDisplay: "exceptZero", minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function DailyChange({ current, prior }: { current?: number | null; prior?: number | null }) {
  const change = current != null && prior != null && prior > 0 ? (current - prior) / prior : null;
  const color = change == null || change === 0 ? undefined : change > 0 ? "text-(--friendly-mint)" : "text-(--status-danger)";
  return <div className="tabular-nums">24h{" "}
    <strong className={color}>{change == null ? <span aria-label="24-hour change unavailable">—</span> : percent.format(change)}</strong>
  </div>;
}

export function DailyTradeChange({ current, prior }: { current?: number; prior?: number }) {
  if (prior !== 0 || current == null) return <DailyChange current={current} prior={prior} />;
  const gained = current > 0;
  return <div className="tabular-nums">24h{" "}
    <strong className={gained ? "text-(--friendly-mint)" : undefined} title={`Previous 24h: 0 trades · Last 24h: ${current}`}>
      {gained ? `+${current.toLocaleString()} ${current === 1 ? "trade" : "trades"} from 0` : percent.format(0)}
    </strong>
  </div>;
}
