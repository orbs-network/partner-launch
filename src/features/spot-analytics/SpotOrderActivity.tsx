import type { ReactNode } from "react";
import { AnalyticsSection, AnalyticsStrip, analyticsColumns } from "@/components/AnalyticsPanels";
import { AnalyticsRangeCard } from "@/components/AnalyticsRangeCard";
import type { AnalyticsSource } from "@/hooks/useAnalyticsPeriodData";
import type { ChartType } from "@/components/AnalyticsChartTools";
import { TimelineBody } from "@/components/AnalyticsTimeline";
import { TrendBody } from "@/components/AnalyticsTrend";
import { spotSupportedChains } from "@/config/spot-chains";
import type { OrderActivity } from "./order-activity";
import { SpotOrderStatuses } from "./SpotOrderStatuses";

const number = new Intl.NumberFormat();
const percent = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 });
const usd = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });
const formatted = (amount: number) => (amount < 1000 ? usd : compact).format(amount);

export function SpotOrderActivity({ source }: { source: AnalyticsSource<OrderActivity> }) {
  function card(key: string, title: string, render: (data: OrderActivity, type: ChartType) => ReactNode, chart?: ChartType) {
    return <AnalyticsRangeCard periodKey={key} title={title} source={source} chart={chart}>{(data, _range, type) => render(data, type)}</AnalyticsRangeCard>;
  }
  function outcome(key: "completed" | "failed", title: string) {
    return card(key, title, d => <TrendBody title={title} value={number.format(d.counts[key])}
      detail={d.total ? percent.format(d.counts[key] / d.total) + " of orders" : undefined}
      warn={key === "failed" && d.total > 0 && d.counts.failed / d.total >= 0.1}
      points={d.buckets.map(b => ({ timestamp: b.timestamp, value: b[key] }))} format={number.format} />);
  }
  return <div className="grid gap-6">
    <AnalyticsSection title="Order activity">
      <div className={analyticsColumns}>
        {card("order-value", "Placed order value", (d, type) => <TimelineBody type={type} title="Placed order value" size="lead" total={d.priced ? <span title={usd.format(d.placedValue)}>{formatted(d.placedValue)}</span> : "—"}
          points={d.buckets.map(b => ({ timestamp: b.timestamp, value: b.orders && !b.priced ? null : b.usd }))} unit="USD" hourly={d.hourly}
          summary={<span>{number.format(d.priced)} of {number.format(d.total)} orders priced</span>} emptyMessage={d.priced ? undefined : "No priced orders in this period."} />, "Bar")}
        <div className="@container grid min-w-0 gap-4">
          <div className="grid gap-3 @[27rem]:grid-cols-2">{outcome("completed", "Completed")}{outcome("failed", "Failed")}</div>
          {card("orders", "Submitted orders", (d, type) => <TimelineBody type={type} title="Submitted orders" size="compact" total={number.format(d.total)} points={d.buckets.map(b => ({ timestamp: b.timestamp, value: b.orders }))} unit="orders" hourly={d.hourly} />, "Bar")}
        </div>
      </div>
    </AnalyticsSection>
    {card("totals", "Period totals", d => <AnalyticsStrip metrics={[["Submitted orders",number.format(d.total)], ["Average priced order", d.priced ? formatted(d.placedValue / d.priced) : "—"], ["Completion rate",d.total ? percent.format(d.counts.completed / d.total) : "—"], ["Active networks",number.format(d.chains.length)]]} />)}
    <AnalyticsSection title="Order breakdown" detail="By submission date">
      <div className={analyticsColumns}>
        {card("outcomes", "Order outcomes", d => <SpotOrderStatuses counts={d.counts} total={d.total} />)}
        {card("networks", "Orders by network", d => d.chains.length ? <ol className="mt-4 grid list-none gap-3 p-0">{d.chains.map(([chain,count]) =>
          <li key={chain}><div className="flex justify-between gap-2 text-[13px]"><span>{spotSupportedChains.find(network => network.id === chain)?.name ?? `Chain ${chain}`}</span><span className="tabular-nums">{number.format(count)} · {percent.format(count / d.total)}</span></div>
            <div aria-hidden="true" className="mt-1.5 h-1.5 bg-(--primary-soft)"><div className="h-full bg-(--friendly-mint)" style={{ width: `${100 * count / d.total}%` }} /></div>
          </li>)}</ol> : <p className="py-5 text-sm text-(--muted)">No orders in this period.</p>)}
      </div>
    </AnalyticsSection>
  </div>;
}
