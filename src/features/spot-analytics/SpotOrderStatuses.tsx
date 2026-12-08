import type { OrderActivity } from "./order-activity";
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
const currency = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" });
const integer = new Intl.NumberFormat();
const percent = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 });

export function SpotOrderStatuses({ counts, valuesByStatus, total }: Pick<OrderActivity, "counts" | "valuesByStatus" | "total">) {
  const shown = statuses.filter(item => counts[item.key] > 0 || (item.key !== "other" && item.key !== "partial"));
  return <>
    <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-(--soft)" aria-hidden="true">
      {total > 0 ? shown.map(({ key, color }) => counts[key] > 0 ? <span key={key} className="h-full border-r-2 border-(--surface) last:border-r-0" style={{ width: `${(counts[key] / total) * 100}%`, background: color }} /> : null) : null}
    </div>
    <div className="mt-3 overflow-x-auto">
      <table aria-label="Order outcomes by count and placed value" className="w-full border-collapse text-right text-[13px] leading-5 tabular-nums">
        <thead className="text-xs text-(--muted)">
          <tr className="border-b border-(--edge) [&>th]:py-2 [&>th]:font-medium">
            <th scope="col" className="text-left">Outcome</th>
            <th scope="col" className="pl-2">Orders</th>
            <th scope="col" className="pl-2">Share</th>
            <th scope="col" className="pl-2">Value (USD)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-(--edge)">
          {shown.map(({ key, label, color }) => {
            const count = counts[key];
            const value = valuesByStatus[key];
            return <tr key={key}>
              <th scope="row" className="py-2 text-left font-medium">
                <span className="flex items-center gap-2"><span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: color }} />{label}</span>
              </th>
              <td className="py-2 pl-2">{integer.format(count)}</td>
              <td className="py-2 pl-2 text-(--muted)">{total ? percent.format(count / total) : "—"}</td>
              <td className="py-2 pl-2 font-medium">
                {value || count === 0 ? currency.format(value?.usd ?? 0) : <span className="font-normal text-(--muted)">Unpriced</span>}
                {value && value.priced < count && <span className="block text-xs font-normal text-(--muted)">{integer.format(value.priced)} of {integer.format(count)} priced</span>}
              </td>
            </tr>;
          })}
        </tbody>
      </table>
    </div>
  </>;
}
