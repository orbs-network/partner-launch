import type { ReactNode } from "react";
import { AnalyticsRefresh } from "@/components/AnalyticsRangeCard";
import type { AnalyticsSource } from "@/hooks/useAnalyticsPeriodData";
import { chainById } from "@/config/supported-chains";
import type { PerpsRequest } from "../pending-requests/request-record";
import { AnalyticsDetails } from "./AnalyticsDetails";
import { fetchAffiliateAnalytics, fetchAffiliateInterest, type InterestMetrics } from "./affiliate-api";
import { fetchPerpsAnalytics, type PerpsAnalytics as Metrics } from "./api";

export function PerpsAnalytics({ request, navigation }: { request: PerpsRequest; navigation?: ReactNode }) {
  const chainId = request.chainIds[0];
  if (request.chainIds.length !== 1) return <div className="grid gap-5">{navigation}<p role="status">Analytics requires a workspace with one network.</p></div>;
  const affiliate = request.affiliateId;
  const scopeNote = (data: InterestMetrics) => data.scope === "network" ? `${chainById(chainId)?.name ?? "Shared Perps"} network figures · DEX data unavailable`
    : data.indexedWalletCount === undefined ? undefined : `Partial coverage · ${data.indexedWalletCount} linked wallets`;
  const source = {
    key: ["perps-public-analytics", request.partnerId, affiliate, chainId],
    read: (range, signal) => affiliate ? fetchAffiliateAnalytics(affiliate, chainId, range, signal) : fetchPerpsAnalytics(request.partnerId, chainId, signal, range),
    staleTime: 60_000,
    scopeNote,
  } satisfies AnalyticsSource<Metrics>;
  const interestSource: AnalyticsSource<InterestMetrics> = affiliate ? {
    ...source, key: [...source.key, "open-interest"], read: (range, signal) => fetchAffiliateInterest(affiliate, chainId, range, signal),
  } : source;
  return <section aria-label="Perps analytics" className="grid gap-4">
    <div className="flex flex-wrap items-center justify-between gap-3">{navigation}<AnalyticsRefresh scope={source.key} /></div>
    {affiliate && <p className="text-[13px] leading-relaxed text-(--muted)">DEX figures include activity after wallets linked their referral, including trades placed elsewhere.</p>}
    <AnalyticsDetails source={source} interestSource={interestSource} lane={{ partnerId: affiliate ? "global" : request.partnerId, chainIds: [String(chainId)] }} affiliate={!!affiliate} />
  </section>;
}
