import { AnalyticsRangeCard } from "@/components/AnalyticsRangeCard";
import { AnalyticsSection, analyticsColumns } from "@/components/AnalyticsPanels";
import { withTimeout } from "@/lib/abort-signal";
import type { AnalyticsSource } from "@/hooks/useAnalyticsPeriodData";
import { AnalyticsSeriesPlot } from "./AnalyticsSeriesPlot";
import { TopUsersByVolume } from "./TopUsersByVolume";
import type { TraderMetrics } from "./trader-metrics";

export function TraderMetricsSection({ partnerId, chainId, affiliateId, queryScope }: {
  partnerId: string; chainId: number; affiliateId?: string; queryScope: readonly unknown[];
}) {
  const source: AnalyticsSource<TraderMetrics> = {
    key: [...queryScope, "trader-metrics"], staleTime: 60_000, retry: () => false,
    read: async (range, signal) => {
      const params = new URLSearchParams({ partnerId, chainId: String(chainId), range });
      if (affiliateId) params.set("affiliateId", affiliateId);
      const response = await fetch(`/api/perps-trader-metrics?${params}`, { signal: withTimeout(signal, 20_000) });
      if (!response.ok) throw new Error("Trader metrics are temporarily unavailable.");
      return response.json();
    },
    scopeNote: d => d.indexedWalletCount !== undefined ? `Partial coverage · ${d.indexedWalletCount} indexed referrals` : undefined,
  };
  return <AnalyticsSection title="Traders">
    <div className={analyticsColumns}>
      <AnalyticsRangeCard source={source} periodKey="daily-users" title="Daily unique users" chart="Bar">{(d,r,type) =>
        <AnalyticsSeriesPlot key={r} rows={d.days} type={type} series={[{ key: "unique", name: "Unique trading wallets" }]} unit="Wallets per UTC day"/>}
      </AnalyticsRangeCard>
      <AnalyticsRangeCard source={source} periodKey="new-users" title="Cumulative new users" chart="Bar">{(d,r,type) =>
        <AnalyticsSeriesPlot key={r} rows={d.days} type={type} unit="First-time trading wallets" secondaryUnit="Cumulative wallets"
          series={[{ key: "newUsers", name: "Daily new users" }, { key: "cumulative", name: "Cumulative new users", secondary: true }]} />}
      </AnalyticsRangeCard>
    </div>
    <div className={analyticsColumns}>
      <AnalyticsRangeCard source={source} periodKey="traders-by-coin" title="Unique traders by coin" chart="Bar">{(d,r,type) =>
        <AnalyticsSeriesPlot key={r} rows={d.days} type={type} percent stacked unit="Share of wallet–coin pairs" secondaryUnit="Unique wallets"
          series={[...d.tokens.map((name,i) => ({ name, key: "shares." + i })),
            ...(d.days.some(day => day.otherShare > 0) ? [{ key: "otherShare", name: "Others" }] : []),
            { key: "unique", name: "Total unique users", secondary: true }]} />}
      </AnalyticsRangeCard>
      <AnalyticsRangeCard source={source} expandable={false} periodKey="top-users" title="Top users by volume">{(d,r) =>
        <TopUsersByVolume key={r} chainId={chainId} users={d.users} totalUsers={d.totalUsers}/>}
      </AnalyticsRangeCard>
    </div>
  </AnalyticsSection>;
}
