import type { ReactNode } from "react";
import type { Activity, Platform } from "./analytics-details";
import { CurrencyValue } from "./CurrencyValue";
import type { PerpsAnalyticsRange } from "./range";

const number = new Intl.NumberFormat();
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
function value(amount: number | null, currency = false) {
  return currency ? <CurrencyValue amount={amount} /> : amount == null ? "—" : number.format(amount);
}
// The last card stretches across any columns left empty in its row (2 columns on phones, 4 from sm).
const phoneSpan = ["", "col-span-2"];
const wideSpan = ["", "sm:col-span-4", "sm:col-span-3", "sm:col-span-2"];
function fill(index: number, count: number) {
  if (index !== count - 1) return "";
  return `${phoneSpan[count % 2]} ${wideSpan[count % 4]}`;
}
function Metric({ label, amount, className = "" }: { label: string; amount: ReactNode; className?: string }) {
  return <div className={`${className} min-w-0 rounded-[20px] border border-(--edge) bg-(--surface) p-4 sm:p-5`}><dt className="text-[13px] font-medium text-(--muted)">{label}</dt><dd className="m-0 mt-2 text-[20px] font-semibold tracking-[-0.4px] tabular-nums wrap-anywhere text-(--text)">{amount}</dd></div>;
}
function SectionHeading({ id, title, detail }: { id: string; title: string; detail?: string }) {
  return <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"><h3 id={id} className="text-base font-semibold tracking-[-0.2px]">{title}</h3>{detail ? <p className="text-[13px] text-(--muted)">{detail}</p> : null}</div>;
}

export function AnalyticsDetails({ activity, platform, snapshotAt, rangeLabel, range, recordedVolume, volume24h, openInterest, showPlatform = true }: { activity: Activity; platform: Platform | null; snapshotAt: string | null; rangeLabel: string; range: PerpsAnalyticsRange; recordedVolume: number | null; volume24h: number | null; openInterest: number | null; showPlatform?: boolean }) {
  const activityCards: [string, ReactNode][] = [
    ["All-time volume", value(recordedVolume, true)],
    ...(range === "24h" ? [] : [["Volume, last 24 hours", value(volume24h, true)] as [string, ReactNode]]),
    ["Executed volume", value(activity.volume, true)], ["Trades", value(activity.trades)],
    ["Estimated traders", value(activity.traders)], ["Average trade size", value(activity.average, true)],
    ["Deposits", value(activity.deposits, true)], ["Withdrawals", value(activity.withdrawals, true)],
    ["Liquidated positions", value(activity.liquidations)],
  ];
  const platformCards: [string, ReactNode][] = [
    ["Open interest", value(openInterest, true)], ["Accounts", value(platform?.accounts ?? null)], ["Accounts with positions", value(platform?.activeAccounts ?? null)],
    ["Open positions", value(platform?.positions ?? null)], ["Total equity", value(platform?.equity ?? null, true)],
    ["Available balance", value(platform?.available ?? null, true)], ["Margin used", value(platform?.margin ?? null, true)],
  ];
  const total = activity.volume;
  return <div className="grid gap-4">
    <section aria-labelledby="perps-activity-title" className="grid gap-2">
      <SectionHeading id="perps-activity-title" title="Trading activity" detail={rangeLabel} />
      <dl className="m-0 grid grid-cols-2 gap-3 sm:grid-cols-4">{activityCards.map(([label, amount], index) => <Metric key={label} label={label} amount={amount} className={fill(index, activityCards.length)} />)}</dl>
    </section>
    <section aria-labelledby="perps-markets-title" className="overflow-hidden rounded-[22px] border border-(--edge) bg-(--surface) px-5 py-5 sm:px-6 sm:py-6">
      <SectionHeading id="perps-markets-title" title="Top markets" detail={`By volume · ${rangeLabel}`} />
      {activity.markets.length ? <ol className="m-0 mt-1 list-none p-0">{activity.markets.map((market, index) => {
        const share = total > 0 ? Math.min(100, (market.volume / total) * 100) : 0;
        return <li key={market.symbol} className="grid grid-cols-[24px_minmax(0,1fr)_auto] items-start gap-3 border-t border-(--edge) py-4 first:border-t-0 last:pb-0"><span className="pt-0.5 text-[13px] tabular-nums text-(--muted)">{String(index + 1).padStart(2, "0")}</span><div className="min-w-0"><p className="text-sm font-semibold wrap-anywhere">{market.symbol}</p><p className="mt-1 text-[13px] text-(--muted)">{number.format(market.trades)} {market.trades === 1 ? "trade" : "trades"} · {number.format(market.traders)} estimated {market.traders === 1 ? "trader" : "traders"}</p><div className="mt-2 h-1 overflow-hidden rounded-full bg-(--soft)" aria-hidden="true"><div className="h-full rounded-full bg-(--link)" style={{ width: `${share}%` }} /></div></div><div className="text-right"><p className="text-sm font-semibold tabular-nums"><CurrencyValue amount={market.volume} /></p><p className="mt-1 text-[13px] tabular-nums text-(--muted)">{share.toFixed(1)}% of volume</p></div></li>;
      })}</ol> : <p role="status" className="mt-3 text-sm text-(--muted)">No trades in this period.</p>}
    </section>
    {showPlatform ? <section aria-labelledby="perps-platform-title" className="grid gap-2">
      <SectionHeading id="perps-platform-title" title="Platform snapshot" detail={snapshotAt ? `Latest snapshot · ${dateTime.format(new Date(snapshotAt))}` : "No snapshot yet"} />
      <dl className="m-0 grid grid-cols-2 gap-3 sm:grid-cols-4">{platformCards.map(([label, amount], index) => <Metric key={label} label={label} amount={amount} className={fill(index, platformCards.length)} />)}</dl>
    </section> : null}
  </div>;
}
