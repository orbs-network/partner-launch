import type { ReactNode } from "react";
import { AnalyticsRefresh } from "@/components/AnalyticsRangeCard";
import type { AnalyticsSource } from "@/hooks/useAnalyticsPeriodData";
import type { PerpsRequest } from "../pending-requests/request-record";
import { TraderMetricsSection } from "./TraderMetricsSection";
import { AnalyticsDetails } from "./AnalyticsDetails";
import { fetchAffiliateAnalytics, fetchAffiliateInterest, type InterestMetrics } from "./affiliate-api";
import { fetchPerpsAnalytics, type PerpsAnalytics as Metrics } from "./api";

export function PerpsAnalytics({ request, navigation }: { request: Pick<PerpsRequest, "affiliateId" | "partnerId" | "chainIds">; navigation?: ReactNode }) {
  const chainId = request.chainIds[0];
  if (request.chainIds.length !== 1) return <div className="grid gap-5">{navigation}<p role="status">Analytics requires a workspace with one network.</p></div>;
  const affiliate = request.affiliateId;
  const scopeNote = (data: InterestMetrics) => data.indexedWalletCount === undefined ? undefined : `Partial coverage · ${data.indexedWalletCount} linked wallets`;
  const source = {
    key: [affiliate ? "perps-affiliate-analytics" : "perps-public-analytics", request.partnerId, affiliate, chainId],
    read: (range, signal) => affiliate ? fetchAffiliateAnalytics(affiliate, chainId, range, signal) : fetchPerpsAnalytics(request.partnerId, chainId, range, signal),
    staleTime: 60_000,
    scopeNote,
  } satisfies AnalyticsSource<Metrics>;
  const interestSource: AnalyticsSource<InterestMetrics> = affiliate ? {
    ...source, key: [...source.key, "open-interest"], read: (range, signal) => fetchAffiliateInterest(affiliate, chainId, range, signal),
  } : source;
  return <section aria-label="Perps analytics" className="grid gap-4">
    <div className="flex flex-wrap items-center justify-between gap-3">{navigation}<AnalyticsRefresh scope={source.key} /></div>
    <AnalyticsDetails source={source} interestSource={interestSource} lane={{ partnerId: affiliate ? "global" : request.partnerId, chainIds: [String(chainId)] }} affiliate={affiliate} />
    <TraderMetricsSection partnerId={affiliate ? "global" : request.partnerId} chainId={chainId} affiliateId={affiliate} queryScope={source.key} />
  </section>;
}
