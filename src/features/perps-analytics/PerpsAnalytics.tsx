import { useRef, useState, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { BarChart3, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { replaceSearchParam, useSearchLocation } from "@/hooks/useSearchLocation";
import { AnalyticsSkeleton } from "@/components/AnalyticsSkeleton";
import type { PerpsRequest } from "../pending-requests/request-record";
import { fetchPerpsAnalytics } from "./api";
import { AnalyticsDetails } from "./AnalyticsDetails";
import { analyticsRanges, parsePerpsAnalyticsRange, type PerpsAnalyticsRange } from "./range";
import { fetchAffiliateAnalytics } from "./affiliate-api";

export function PerpsAnalytics({ request, navigation }: { request: PerpsRequest; navigation?: ReactNode }) {
  return <PartnerAnalytics key={`${request.partnerId}:${request.affiliateId ?? ""}`} request={request} navigation={navigation} />;
}

function PartnerAnalytics({ request, navigation }: { request: PerpsRequest; navigation?: ReactNode }) {
  const range = parsePerpsAnalyticsRange(new URLSearchParams(useSearchLocation()).get("range"));
  const chainId = request.chainIds.length === 1 ? request.chainIds[0] : undefined;
  const [refreshing, setRefreshing] = useState(false);
  const pointerSelection = useRef(false);
  const [settledRange, setSettledRange] = useState(range);
  const query = useQuery({
    queryKey: ["perps-public-analytics", request.partnerId, request.affiliateId, chainId, range],
    enabled: chainId !== undefined,
    queryFn: ({ signal }) => request.affiliateId ? fetchAffiliateAnalytics(request.affiliateId, chainId!, range, signal) : fetchPerpsAnalytics(request.partnerId, chainId!, signal, range),
    // Keep the controls mounted while a new range loads.
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    refetchInterval: 60_000,
    retry: 1,
  });
  if (!query.isFetching && !query.isPlaceholderData && settledRange !== range) setSettledRange(range);
  if (chainId === undefined) return <div className="grid gap-5">{navigation}<p role="status" className="rounded-2xl border border-(--edge) bg-(--surface) p-6 text-sm text-(--muted)">Analytics requires a workspace with one network.</p></div>;
  function changeRange(value: PerpsAnalyticsRange) { replaceSearchParam("range", value); }
  function refresh() {
    setRefreshing(true);
    void query.refetch().finally(() => setRefreshing(false));
  }
  const data = query.data;
  const busy = refreshing || query.isPlaceholderData;
  return <section aria-label="Perps analytics" aria-busy={busy} className="grid gap-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      {navigation}
      <div className="flex flex-wrap items-center gap-2"><Select value={range} onValueChange={(value) => changeRange(parsePerpsAnalyticsRange(value))}>
        <SelectTrigger aria-label="Trading activity period" data-focus-style="outline" className="min-w-[170px] rounded-full px-4"><SelectValue /></SelectTrigger>
        <SelectContent onPointerDownCapture={() => { pointerSelection.current = true; }} onCloseAutoFocus={event => { if (pointerSelection.current) event.preventDefault(); pointerSelection.current = false; }}>{(Object.keys(analyticsRanges) as PerpsAnalyticsRange[]).map(value => <SelectItem key={value} value={value}>{analyticsRanges[value].label}</SelectItem>)}</SelectContent>
      </Select><Button type="button" variant="outline" size="icon" data-focus-style="outline" aria-label="Refresh analytics" title="Refresh analytics" aria-busy={refreshing} className="size-11 min-h-11 rounded-full border border-(--edge) bg-(--control-bg) p-0 text-(--muted) hover:border-(--selected-border) hover:bg-(--control-hover) hover:text-(--link) max-[720px]:size-11" disabled={refreshing} onClick={refresh}><span className={`inline-flex items-center justify-center leading-none ${refreshing ? "animate-spin motion-reduce:animate-none" : ""}`}><RefreshCw size={17} aria-hidden="true" /></span></Button></div>
    </div>
    {query.isPending || query.isPlaceholderData || (query.isFetching && settledRange !== range) ? <AnalyticsSkeleton product="perps" /> : !data ?
      <div role="alert" className="rounded-[20px] border border-(--edge) bg-(--surface) p-6"><BarChart3 size={24} className="text-(--link)" aria-hidden="true" /><h3 className="mt-3 font-semibold">Analytics is unavailable</h3><p className="mt-2 text-sm text-(--muted)">{request.affiliateId && query.error instanceof Error ? query.error.message : "We couldn’t load trading metrics. Try again."}</p><Button type="button" variant="secondary" className="mt-4" disabled={refreshing} onClick={refresh}>Try again</Button></div> :
      <>
        {query.isError && !query.isFetching ? <p role="alert" className="rounded-xl border border-(--warning-border) bg-(--warning-bg) p-3 text-sm text-(--warning-text)">We couldn’t refresh these figures. Showing the last loaded data.</p> : null}
        {request.affiliateId ? <p className="text-[13px] leading-relaxed text-(--muted)">Figures include recorded activity after wallets linked to this affiliate, including activity outside this DEX. They do not represent affiliate earnings.</p> : null}
        <AnalyticsDetails showPlatform={!request.affiliateId} activity={data.activity} platform={data.platform} snapshotAt={data.snapshotAt} rangeLabel={analyticsRanges[range].label} range={range} recordedVolume={data.recordedVolume} volume24h={data.volume24h} openInterest={data.openInterest} />
      </>}
  </section>;
}
