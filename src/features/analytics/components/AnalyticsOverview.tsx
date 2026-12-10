import { ChartHelp } from "@/components/ChartHelp";
import { marketToken } from "@/lib/market-token";
import { lazy, Suspense } from "react";
import { ExecutedTradesPreview } from "@/components/ExecutedTradesPreview";
import { DailyTradeChange } from "@/components/DailyChange";
import { ChartPreview } from "@/components/ChartPreview";
import { TrendBody } from "@/components/AnalyticsTrend";
import { AnalyticsTimeline } from "@/components/AnalyticsTimeline";
import { analyticsColumns, analyticsPanel } from "@/components/AnalyticsPanels";
import { Skeleton } from "@/components/ui/skeleton";
import type { PartnerAnalyticsStats } from "../reference";
import { formatCurrency, formatNumber, formatPercent, marketNotionalShare, pluralizeCount } from "../reference";
import { MetricSummary, type SummaryMetric } from "./MetricSummary";

const MetricChart = lazy(() => import("./MetricChart").then(module => ({ default: module.MetricChart })));
const volumeMetric = { key: "executedNotional", label: "Executed notional", caption: "TEE-confirmed executed position notional", kind: "bar" } as const;

const periodMetrics: readonly SummaryMetric[] = [
  { key: "averageTradeSize", label: "Average trade size", format: "currency" },
  { key: "users", label: "Traders", format: "number" },
  { key: "trades", label: "Trades", format: "number" },
  { key: "liquidations", label: "Liquidated positions", format: "number" },
  { key: "deposits", label: "User deposits", format: "currency" },
  { key: "withdrawals", label: "User withdrawals", format: "currency" },
  { key: "netDeposits", label: "Net deposits", format: "currency" },
  { key: "netFunding", label: "Net funding", format: "currency" },
];

export function AnalyticsOverview({ stats, refreshScope }: { stats: PartnerAnalyticsStats; refreshScope: readonly unknown[] }) {
  const points = (key: "trades" | "grossOpenInterest" | "netDeposits") => stats.series.map(p => ({ timestamp: Date.parse(p.date), value: p[key] }));
  return (
    <div className="grid gap-4">
      <div className={analyticsColumns}>
        <Suspense fallback={<div role="status" aria-label="Loading executed notional chart"><Skeleton className="h-72 w-full" /></div>}>
          <MetricChart refreshScope={refreshScope} data={stats.series} metric={volumeMetric} headline={formatCurrency(stats.totals.executedNotional, true)} />
        </Suspense>
        <div className="grid gap-4">
          <div className="grid grid-cols-2 gap-4">
            <ExecutedTradesPreview><TrendBody interactive={false} title="Executed trades" value={formatNumber(stats.totals.trades)} points={points("trades")} format={formatNumber} detail={<DailyTradeChange current={stats.dailyTrades?.current} prior={stats.dailyTrades?.prior} />} /></ExecutedTradesPreview>
            <ChartPreview title="Open interest" target="open-interest-chart">
              <TrendBody interactive={false} title="Open interest" value={formatCurrency(stats.totals.grossOpenInterest, true)} points={points("grossOpenInterest")} format={v => formatCurrency(v)} />
            </ChartPreview>
          </div>
          <AnalyticsTimeline refreshScope={refreshScope} title="Net deposits" total={formatCurrency(stats.totals.netDeposits, true)} points={points("netDeposits")} hourly={stats.range === "24h"} unit="USD" size="compact" />
        </div>
      </div>
      <MetricSummary title="Period activity" totals={stats.totals} metrics={periodMetrics} />
      <div className={analyticsColumns}>
        <section aria-labelledby="analytics-markets-heading" className={analyticsPanel}>
          <div className="mb-3 flex items-center"><h2 id="analytics-markets-heading" className="text-sm font-medium">Top markets</h2><ChartHelp title="Top markets" /></div>
          {stats.markets.length === 0 ? (
            <p className="py-12 text-center text-sm text-(--muted)" role="status">No completed trades in this period.</p>
          ) : (
            <ol className="list-none divide-y divide-(--edge)">
              {stats.markets.slice(0, 5).map((market, index) => {
                const share = marketNotionalShare(market.executedNotional, stats.totals.executedNotional);
                return (
                  <li key={market.symbol} className="py-2.5">
                    <div className="flex items-baseline gap-2 text-xs">
                      <span className="w-4 shrink-0 text-[13px] text-(--muted)" aria-hidden="true">{index + 1}</span>
                      <strong className="min-w-0 font-medium wrap-anywhere">{marketToken(market.symbol)}</strong>
                      <span className="ml-auto shrink-0 font-medium tabular-nums">{formatCurrency(market.executedNotional, true)}</span>
                    </div>
                    <div className="mt-2 flex items-center gap-3">
                      <div role="meter" aria-label={`${marketToken(market.symbol)} share of executed notional`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Number((share * 100).toFixed(1))} className="h-1.5 flex-1 overflow-hidden rounded-full bg-(--soft)">
                        <div className="h-full rounded-full bg-(--link)" style={{ width: `${share * 100}%` }} />
                      </div>
                      <span className="text-[13px] tabular-nums text-(--muted)">{formatPercent(share)}</span>
                    </div>
                    <p className="mt-2 flex flex-wrap gap-x-4 text-[13px] text-(--muted)">
                      <span>{formatNumber(market.trades)} {pluralizeCount(market.trades, "trade")}</span>
                      <span>{formatNumber(market.traders)} {pluralizeCount(market.traders, "trader")}</span>
                    </p>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
        <div id="open-interest-chart" tabIndex={-1} className="grid min-w-0">
          <AnalyticsTimeline refreshScope={refreshScope} title="Open interest" initialType="Area" total={formatCurrency(stats.totals.grossOpenInterest, true)} points={points("grossOpenInterest")} hourly={stats.range === "24h"} unit="USD" />
        </div>
      </div>
      <div id="executed-trades-chart" tabIndex={-1} role="region" aria-label="Full executed trades chart">
        <AnalyticsTimeline refreshScope={refreshScope} title="Executed trades" size="lead" total={formatNumber(stats.totals.trades)}
          points={points("trades")} hourly={stats.range === "24h"} unit="count" />
      </div>
    </div>
  );
}
