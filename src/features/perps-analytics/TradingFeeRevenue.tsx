import { TimelineBody } from "@/components/AnalyticsTimeline";
import type { ChartType } from "@/components/AnalyticsChartTools";
import type { PerpsAnalytics } from "./api";
import { summarizeTradingFees } from "./trading-fees";

const amount = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });

export function TradingFeeRevenue({ data, hourly, type }: { data: PerpsAnalytics; hourly: boolean; type: ChartType }) {
  const { amount: fees, covered, points } = summarizeTradingFees(data.activity);
  const trades = data.activity.trades;
  return <TimelineBody title="Platform fees" size="compact" unit="USDC" hourly={hourly} type={type} points={points}
    total={fees === null ? "Unavailable" : <>{amount.format(fees)} <span className="text-sm font-medium tracking-normal text-(--muted)">USDC</span></>}
    summary={covered < trades && <span className="text-(--warning-text)">Partial coverage · fees recorded for {covered} of {trades} trades</span>}
    emptyMessage={!trades ? "No executed trades in this period." : !covered ? "No fee amounts were reported for these trades."
      : !points.some(p => p.value !== null && p.value > 0) && covered < trades ? "Complete fee history is unavailable." : undefined} />;
}
