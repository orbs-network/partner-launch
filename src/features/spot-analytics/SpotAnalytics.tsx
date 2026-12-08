import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { AnalyticsSkeleton } from "@/components/AnalyticsSkeleton";
import { Button } from "@/components/ui/button";
import { SpotChainSelector } from "./SpotChainSelector";
import { spotSupportedChains } from "@/config/spot-chains";
import { parseAnalyticsRange } from "@/lib/analytics-range";
import { useSearchLocation } from "@/hooks/useSearchLocation";
import { partnerAdapters } from "./catalog";
import { SpotFees } from "./SpotFees";
import { AnalyticsRangeCard, AnalyticsRefresh } from "@/components/AnalyticsRangeCard";
import { usePeriodData, type AnalyticsSource } from "@/hooks/useAnalyticsPeriodData";
import type { SpotRequest } from "../pending-requests/request-record";
import { SpotOrderActivity } from "./SpotOrderActivity";
import { fetchSpotAnalytics, SpotAnalyticsError } from "./api";
import { summarizeOrders, type OrderActivity } from "./order-activity";

export function SpotAnalytics({ request, navigation }: { request: Pick<SpotRequest, "feesWallet" | "partnerId">; navigation?: ReactNode }) {
  const partnerId = request.partnerId;
  if (!partnerId) return <section aria-label="Spot analytics" className="grid gap-5">{navigation}
    <div className="rounded-xl border border-(--edge) bg-(--surface) p-6"><h2 className="text-lg font-semibold">Analytics starts after approval</h2>
      <p className="mt-2 text-sm text-(--muted)">Order activity appears once your Spot configuration is live.</p></div>
  </section>;
  return <PartnerAnalytics key={partnerId} partnerId={partnerId} wallet={request.feesWallet} navigation={navigation} />;
}

function PartnerAnalytics({ partnerId, wallet, navigation }: { partnerId: string; wallet: string; navigation?: ReactNode }) {
  const [chosen, setChosen] = useState<number>();
  const catalog = useQuery({
    queryKey: ["spot-partner-adapters", partnerId],
    queryFn: ({ signal }) => partnerAdapters(partnerId, signal),
    staleTime: 10 * 60_000,
    refetchInterval: 10 * 60_000,
  });
  const params = new URLSearchParams(useSearchLocation());
  const volumeRange = parseAnalyticsRange(params.get("range-order-value") ?? params.get("range"));
  const allChains = activitySource(partnerId, catalog.data);
  const volume = usePeriodData(allChains, volumeRange, !!catalog.data);
  const chainIds = volume.data?.chains.map(([id]) => id) ?? (chosen === undefined ? [] : [chosen]);
  const chains = chainIds.map(id =>
    spotSupportedChains.find(chain => chain.id === id) ?? { id, name: `Chain ${id}` }).sort((a, b) => a.name.localeCompare(b.name));
  if (chosen !== undefined && volume.data && !chains.some(chain => chain.id === chosen)) setChosen(undefined);
  const source = chosen === undefined ? allChains : activitySource(partnerId, catalog.data, chosen);
  return <section aria-label="Spot analytics" className="grid gap-4">
    <div className="flex flex-wrap items-center justify-between gap-3">{navigation}
      <div className="ms-auto flex items-center gap-2">
        <SpotChainSelector chains={chains} selected={chosen} onSelect={setChosen} />
        <AnalyticsRefresh scope={["spot-analytics", partnerId]} />
      </div>
    </div>
    {catalog.data ? <>
      <SpotOrderActivity source={source} />
      <AnalyticsRangeCard source={source} periodKey="spot-fees" title="Spot fees" size="metric" expandable={false}>
        {data => <SpotFees orders={data.feeOrders} wallet={wallet} scope={source.key} />}
      </AnalyticsRangeCard>
    </> : catalog.isError ? <div role="alert" className="text-sm">Couldn’t load the Spot chain catalog.
      <Button type="button" variant="ghost" onClick={() => void catalog.refetch()}>Try again</Button>
    </div> : <AnalyticsSkeleton product="spot" />}
  </section>;
}

function activitySource(partnerId: string, catalog?: Map<string, string>, chainId?: number): AnalyticsSource<OrderActivity> {
  return {
    key: ["spot-analytics", partnerId, chainId ?? "all"],
    read: async (range, signal) => {
      const data = await fetchSpotAnalytics(partnerId, range, signal, chainId, catalog);
      return summarizeOrders(data.orders, data.window);
    },
    staleTime: 30_000,
    refetchInterval: 5 * 60_000,
    retry: (attempt, error) => !(error instanceof SpotAnalyticsError && error.status < 500) && attempt < 1,
  };
}
