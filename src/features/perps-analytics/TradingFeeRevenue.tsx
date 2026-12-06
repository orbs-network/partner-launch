import { TimelineBody } from "@/components/AnalyticsTimeline";
import type { ChartType } from "@/components/AnalyticsChartTools";
import type { PerpsAnalytics } from "./api";
import { summarizeTradingFees } from "./trading-fees";

const amount = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });

export function TradingFeeRevenue({ data, affiliate, hourly, type }: { data: PerpsAnalytics; affiliate: boolean; hourly: boolean; type: ChartType }) {
  if (affiliate && data.scope === "network") return <p role="status" className="py-5 text-sm text-(--muted)">Fees for referred traders are unavailable for this period.</p>;
  const { amount: fees, covered, points } = summarizeTradingFees(data.activity);
  const trades = data.activity.trades;
  return <TimelineBody title="Fees" unit="USDC" size="compact" hourly={hourly} type={type} points={points}
    total={fees === null ? "Unavailable" : <>{amount.format(fees)} <span className="text-sm font-medium tracking-normal text-(--muted)">USDC</span></>}
    summary={covered < trades && <span className="text-(--warning-text)">Partial coverage · fees recorded for {covered} of {trades} trades</span>}
    emptyMessage={!trades ? "No executed trades in this period." : !covered ? "No fee amounts were reported for these trades."
      : !points.some(p => p.value !== null && p.value > 0) && covered < trades ? "Complete fee history is unavailable." : undefined} />;
}
