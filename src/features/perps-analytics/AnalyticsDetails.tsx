import type { ReactNode } from "react";
import { AnalyticsSection, AnalyticsStrip, analyticsColumns } from "@/components/AnalyticsPanels";
import { DailyChange } from "@/components/DailyChange";
import { ChartPreview, ChartPreviewSkeleton } from "@/components/ChartPreview";
import { ExecutedTradesPreview } from "@/components/ExecutedTradesPreview";
import { AnalyticsRangeCard } from "@/components/AnalyticsRangeCard";
import { usePeriodData, type AnalyticsSource } from "@/hooks/useAnalyticsPeriodData";
import { analyticsWindow, isPreset } from "@/lib/analytics-range";
import type { ChartType } from "@/components/AnalyticsChartTools";
import { TradingFeeRevenue } from "./TradingFeeRevenue";
import { TimelineBody } from "@/components/AnalyticsTimeline";
import { TrendBody, PeriodChange } from "@/components/AnalyticsTrend";
import { useSearchLocation } from "@/hooks/useSearchLocation";
import { Skeleton } from "@/components/ui/skeleton";
import type { PerpsAnalytics } from "./api";
import type { InterestMetrics } from "./affiliate-api";
import { CurrencyValue } from "./CurrencyValue";
import { lastInterestInterval } from "./interest-comparison";
import { OpenInterestChange } from "./OpenInterestChange";
import { MarketVolume } from "./MarketVolume";
import { parsePerpsAnalyticsRange, type PerpsAnalyticsRange } from "./range";

const number = new Intl.NumberFormat();
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const usd = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" });
function value(amount: number | null | undefined, currency = false) {
  return currency ? <CurrencyValue amount={amount} /> : amount == null ? <span aria-label="Unavailable">—</span> : number.format(amount);
}
const tradePoints = (data: PerpsAnalytics) => data.activity.intervals.map(p => ({ timestamp: p.timestamp, value: p.trades ?? null }));
const period = (range: PerpsAnalyticsRange) => range === "24h" ? "24 hours" : isPreset(range) ? range.replace("d", " days") : "period";

const utcDay = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" });
const utcHour = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

function interestHeadline(data: InterestMetrics, range: PerpsAnalyticsRange) {
  if (data.openInterest !== null) {
    return { amount: data.openInterest, asOf: data.snapshotAt ? Date.parse(data.snapshotAt) : undefined, detail: data.snapshotAt && `Latest snapshot · ${dateTime.format(new Date(data.snapshotAt))}` };
  }
  const point = lastInterestInterval(data.interestHistory, data.updatedAt, range);
  const format = analyticsWindow(range, data.updatedAt).days === 1 ? utcHour : utcDay;
  return { amount: point?.value ?? null, asOf: point?.end,
    detail: point?.trailingGap ? `Last available · ${format.format(point.timestamp)} UTC` : null };
}

export function AnalyticsDetails({ source, interestSource, affiliate, lane }: { lane: { partnerId: string; chainIds: string[] }; source: AnalyticsSource<PerpsAnalytics>; interestSource: AnalyticsSource<InterestMetrics>; affiliate: boolean }) {
  const platform = (data?: InterestMetrics) => !affiliate || data?.scope === "network";
  function card(key: string, title: string | ((data?: PerpsAnalytics) => string), render: (data: PerpsAnalytics, range: PerpsAnalyticsRange, type: ChartType) => ReactNode, chart?: ChartType | ((data?: PerpsAnalytics) => ChartType)) {
    return <AnalyticsRangeCard source={source} periodKey={key} title={title} chart={chart}>{render}</AnalyticsRangeCard>;
  }
  const params = new URLSearchParams(useSearchLocation());
  const base = parsePerpsAnalyticsRange(params.get("range"));
  const tradeRange = parsePerpsAnalyticsRange(params.get("range-trades") ?? params.get("range"));
  const interestRange = parsePerpsAnalyticsRange(params.get("range-history") ?? params.get("range"));
  const interestQuery = usePeriodData(interestSource, interestRange);
  const interest = interestQuery.data;
  const headline = interest && interestHeadline(interest, interestRange);
  const preview = usePeriodData(source, tradeRange);
  const trades = preview.data;
  const totals = usePeriodData(source, base);
  const data = totals.data;
  const latest = data?.platform;
  return <div className="grid gap-6">
    <AnalyticsSection title="Trading activity">
      <div className={analyticsColumns}>
        {card("volume", "Executed volume", (d,r,type) => <TimelineBody type={type} title="Executed volume" total={value(d.activity.volume,true)} size="lead" points={d.activity.intervals} hourly={analyticsWindow(r, d.updatedAt).days === 1} unit="USD"
          summary={<><PeriodChange current={d.activity.volume} previous={d.previous?.volume} period={period(r)} />{r !== "24h" && <span>Last 24h <strong>{value(d.volume24h,true)}</strong></span>}</>}
          emptyMessage={d.activity.intervals.length ? undefined : d.activity.trades ? "Volume history is unavailable for this period." : "No executed volume in this period."} />, "Bar")}
        <div className="@container grid min-w-0 gap-4">
          <div className="grid min-w-0 gap-3 @[27rem]:grid-cols-2">
            <ExecutedTradesPreview>
              {trades ? <>
                {source.scopeNote?.(trades) && <p className="mb-2 text-xs text-(--muted)">{source.scopeNote(trades)}</p>}
                <TrendBody interactive={false} title="Executed trades" value={value(trades.activity.trades)} points={tradePoints(trades)} format={number.format}
                  detail={<DailyChange current={trades.dailyTrades?.current} prior={trades.dailyTrades?.prior} />} />
              </> : preview.isPending ? <ChartPreviewSkeleton label="Loading executed trades" />
                : <p className="text-sm text-(--muted)">Trade count unavailable</p>}
            </ExecutedTradesPreview>
            <ChartPreview title="Open interest" target="open-interest-chart">
              {interest && headline ? <>
                {interestSource.scopeNote?.(interest) && <p className="mb-2 text-xs text-(--muted)">{interestSource.scopeNote(interest)}</p>}
                <TrendBody interactive={false} title="Open interest" value={<CurrencyValue amount={headline.amount} interactive={false} />}
                  detail={<OpenInterestChange amount={headline.amount} asOf={headline.asOf} previous={interest.openInterest24hAgo}
                    scope={platform(interest) ? lane : undefined} />} points={interest.interestHistory} format={usd.format} />
              </> : interestQuery.isPending ? <ChartPreviewSkeleton label="Loading open interest" />
                : <p className="text-sm text-(--muted)">Open interest unavailable</p>}
            </ChartPreview>
          </div>
          {card("revenue", "Fees", (d, r, type) => <TradingFeeRevenue data={d} affiliate={affiliate}
            hourly={analyticsWindow(r, d.updatedAt).days === 1} type={type} />, "Bar")}
        </div>
      </div>
    </AnalyticsSection>
    <AnalyticsSection title="All-time" detail={data && source.scopeNote?.(data)}>
      {data ? <AnalyticsStrip metrics={[["Executed volume", value(data.recordedVolume,true)], ["Executed trades", value(data.lifetime?.trades)], ["Total deposits", value(data.lifetime?.deposits,true)], ["Total withdrawals", value(data.lifetime?.withdrawals,true)]]} />
        : totals.isPending ? <Skeleton className="h-16" aria-label="Loading all-time totals" /> : <p role="status">All-time figures are unavailable.</p>}
    </AnalyticsSection>
    <AnalyticsSection title="Market activity">
      <div className={analyticsColumns}>
        {card("markets", "Top markets by volume", (d,r) => <MarketVolume activity={d.activity} hourly={analyticsWindow(r, d.updatedAt).days === 1} />)}
        <div id="open-interest-chart" tabIndex={-1} className="grid min-w-0">
          <AnalyticsRangeCard source={interestSource} periodKey="history" title="Open interest history" chart="Area">{(d, r, type) => {
            const scoped = affiliate && d.scope !== "network";
            const headline = interestHeadline(d, r);
            return <TimelineBody title="Open interest history" type={type} total={value(headline.amount, true)} points={d.interestHistory}
              hourly={analyticsWindow(r, d.updatedAt).days === 1} unit="USD"
              summary={(scoped || headline.detail) && <>{scoped && <span>Gross open positions of referred traders · USD</span>}{headline.detail && <span>{headline.detail}</span>}</>}
              emptyMessage={d.interestHistory.some(p => p.value !== null) ? undefined : "Open interest snapshots are unavailable for this period."} />;
          }}</AnalyticsRangeCard>
        </div>
      </div>
      <div className={analyticsColumns}>
        {card("flows", "Net deposits", (d,r,type) => <TimelineBody type={type} title="Net deposits" size="compact" total={value(d.activity.deposits - d.activity.withdrawals,true)} points={d.activity.flows ?? []} hourly={analyticsWindow(r, d.updatedAt).days === 1} unit="USD"
            summary={<><span>Deposits <strong>{value(d.activity.deposits,true)}</strong></span><span>Withdrawals <strong>{value(d.activity.withdrawals,true)}</strong></span></>}
            emptyMessage={d.activity.flows?.length ? undefined : d.activity.deposits || d.activity.withdrawals ? "Flow history is unavailable." : "No collateral flows in this period."} />, "Bar")}
        {card("activity", "Period totals", d => <AnalyticsStrip metrics={[["Trades", value(d.activity.trades)], ["Estimated traders", value(d.activity.traders)], ["Average trade size", value(d.activity.average,true)], ["Liquidated positions", value(d.activity.liquidations)]]} />)}
      </div>
    </AnalyticsSection>
    {data && platform(data) && <AnalyticsSection title="Platform snapshot" detail={[source.scopeNote?.(data), data.snapshotAt ? dateTime.format(new Date(data.snapshotAt)) : "No snapshot yet"].filter(Boolean).join(" · ")}>
      <AnalyticsStrip metrics={[["Accounts",value(latest?.accounts)],["Accounts with positions",value(latest?.activeAccounts)],["Open positions",value(latest?.positions)],["Total equity",value(latest?.equity,true)],["Available balance",value(latest?.available,true)],["Margin used",value(latest?.margin,true)]]} />
    </AnalyticsSection>}
    <div id="executed-trades-chart" tabIndex={-1} aria-label="Full executed trades chart" role="region">
      {card("trades", "Executed trades", (d, r, type) => {
        const points = tradePoints(d);
        return <TimelineBody title="Executed trades" total={value(d.activity.trades)} type={type} size="lead"
          points={points} hourly={analyticsWindow(r, d.updatedAt).days === 1} unit="count"
          summary={<PeriodChange current={d.activity.trades} previous={d.previous?.trades} period={period(r)} />}
          emptyMessage={!d.activity.trades ? "No executed trades in this period." : points.some(p => p.value !== null) ? undefined : "Trade history is unavailable for this period."} />;
      }, "Bar")}
    </div>
  </div>;
}
