import { Layers } from "lucide-react";
import type { ReactNode } from "react";
import { AnalyticsSection, analyticsColumns } from "@/components/AnalyticsPanels";
import { AnalyticsRangeCard } from "@/components/AnalyticsRangeCard";
import type { AnalyticsSource } from "@/hooks/useAnalyticsPeriodData";
import type { ChartType } from "@/components/AnalyticsChartTools";
import { TimelineBody } from "@/components/AnalyticsTimeline";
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
    const size = chart ? "lead" : "compact";
    return <AnalyticsRangeCard size={size} periodKey={key} title={title} source={source} chart={chart} refreshable={!!chart || key === "outcomes"}>{(data, _range, type) => render(data, type)}</AnalyticsRangeCard>;
  }
  return <div className="grid gap-6">
    <AnalyticsSection title="Order activity">
      <div className={analyticsColumns}>
        {card("order-value", "Trading volume", (d, type) => <TimelineBody type={type} title="Trading volume" size="lead" total={d.priced ? <span title={usd.format(d.placedValue)}>{formatted(d.placedValue)}</span> : "—"}
          points={d.buckets.map(b => ({ timestamp: b.timestamp, value: b.orders && !b.priced ? null : b.usd }))} unit="USD" hourly={d.hourly}
          summary={d.priced > 0 && d.priced < d.total && <span>{number.format(d.priced)} of {number.format(d.total)} orders priced</span>}
          emptyMessage={d.priced ? undefined : "No priced orders in this period."} />, "Bar")}
        {card("orders", "Submitted orders", (d, type) => <TimelineBody type={type} title="Submitted orders" size="lead" total={number.format(d.total)} points={d.buckets.map(b => ({ timestamp: b.timestamp, value: b.orders }))} unit="orders" hourly={d.hourly} />, "Bar")}
      </div>
    </AnalyticsSection>
    <AnalyticsSection title="Order breakdown" detail="By submission date">
      <div className={analyticsColumns}>
        {card("outcomes", "Order outcomes", d => <SpotOrderStatuses counts={d.counts} valuesByStatus={d.valuesByStatus} total={d.total} />)}
        {card("networks", "Placed Orders by network", d => d.chains.length ? <ol className="mt-4 grid list-none gap-3 p-0">{d.chains.map(([chainId, { count, usd: placedUsd, priced }]) => {
          const chain = spotSupportedChains.find(network => network.id === chainId);
          return <li key={chainId}>
            <div className="flex items-center justify-between gap-2 text-[13px]">
              <span className="flex min-w-0 items-center gap-2">
                {chain ? <img src={chain.logo} alt="" width={18} height={18} className="size-[18px] shrink-0 rounded object-contain" />
                  : <Layers size={18} aria-hidden="true" className="text-(--muted)" />}
                {chain?.name ?? `Chain ${chainId}`}
              </span>
              <div className="text-right tabular-nums">
                <span className="font-medium">{usd.format(placedUsd)}</span>
                <span className="block text-xs text-(--muted)">{number.format(count)} {count === 1 ? "order" : "orders"} · {percent.format(count / d.total)}</span>
                {priced < count && <span className="block text-xs text-(--muted)">{number.format(priced)} of {number.format(count)} priced</span>}
              </div>
            </div>
            <div aria-hidden="true" className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-(--primary-soft)">
              <div className="h-full rounded-full bg-(--friendly-mint)" style={{ width: `${100 * count / d.total}%` }} />
            </div>
          </li>;
        })}</ol> : <p className="py-5 text-sm text-(--muted)">{d.total ? "No networks with positive priced order value in this period." : "No orders in this period."}</p>)}
      </div>
    </AnalyticsSection>
  </div>;
}
