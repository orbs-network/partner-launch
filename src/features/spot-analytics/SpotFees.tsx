import { useInfiniteQuery } from "@tanstack/react-query";
import { zeroAddress } from "viem";
import { analyticsValue } from "@/components/AnalyticsPanels";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { spotSupportedChains } from "@/config/spot-chains";
import type { SpotOrderRef } from "./api";
import { fetchFeePage, summarizeFees } from "./fill-fees";

const usd = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" });

export function SpotFees({ orders, wallet, scope }: { orders: SpotOrderRef[]; wallet: string; scope: readonly unknown[] }) {
  const recipient = wallet.toLowerCase();
  const query = useInfiniteQuery({
    queryKey: [...scope, "fills", recipient, orders],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => fetchFeePage(orders, pageParam, recipient, signal),
    getNextPageParam: page => page.nextOffset < orders.length ? page.nextOffset : undefined,
    enabled: orders.length > 0,
    staleTime: 5 * 60_000,
    refetchInterval: 5 * 60_000,
    retry: false,
  });
  const messageStyle = "text-[13px] text-(--muted)";
  if (!orders.length) return <p className={messageStyle}>No fills reported for orders submitted in this period.</p>;
  if (query.isPending) return <div role="status" aria-label="Loading Spot fill fees" className="grid gap-3"><Skeleton className="h-8 w-28" /><Skeleton className="h-4 w-48" /></div>;
  const pages = query.data?.pages ?? [];
  const totals = summarizeFees(pages);
  const failed = pages.reduce((sum, page) => sum + page.failed, 0);
  const checked = (pages.at(-1)?.nextOffset ?? 0) - failed;
  return <div className="grid gap-4">
    {checked > 0 && <>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><h4 className="text-sm font-medium">Reported execution fees</h4>
          {totals.priced > 0 && <p className={analyticsValue}>{usd.format(totals.usd)}</p>}
          <p className={messageStyle}>{totals.priced ? `USD reported for ${totals.priced} of ${totals.fills} settled fills.`
            : totals.fills ? "No USD execution fee reported for the checked fills." : "No settled fills in the checked orders."}</p>
        </div>
        <div className="min-w-0"><h4 className="text-sm font-medium" title={wallet}>Referral payouts to your revenue wallet</h4>
          {totals.pricedPayouts > 0 && <><p className={analyticsValue}>≈ {usd.format(totals.payoutUsd)}</p>
            <p className={messageStyle}>At fill time · {totals.pricedPayouts} of {totals.payoutCount} payouts priced.</p></>}
          {totals.fills > 0 && totals.payoutCount === 0 && <p className={analyticsValue}>{usd.format(0)}</p>}
          {totals.payouts.length ? <ul className="mt-1 grid list-none gap-2 p-0">{totals.payouts.map(asset =>
            <li key={asset.chainId + asset.token} className="break-words text-sm">
              <strong className="tabular-nums">{asset.amount}</strong>{" "}
              <span title={asset.token}>{asset.token === zeroAddress ? "native token" : asset.token.slice(0, 8) + "…" + asset.token.slice(-6)}</span>
              <span className="block text-[13px] text-(--muted)">{spotSupportedChains.find(chain => chain.id === asset.chainId)?.name ?? `Chain ${asset.chainId}`}</span>
            </li>)}</ul> : <p className={messageStyle}>No referral payouts reported in the checked fills.</p>}
        </div>
      </div>
      <p className={messageStyle} aria-live="polite">{checked} of {orders.length} eligible orders checked, by submission date.</p>
    </>}
    {(query.isError || failed > 0) && <><p role="alert" className={messageStyle}>{failed > 0
      ? `Fee details unavailable for ${failed} checked ${failed === 1 ? "order" : "orders"}. Totals are partial.`
      : "Couldn’t load all requested fee details."}</p>
      <Button type="button" variant="secondary" size="sm" className="min-h-11 justify-self-start" disabled={query.isFetching}
        onClick={() => { if (query.isFetchNextPageError) void query.fetchNextPage(); else void query.refetch(); }}>Retry fee lookup</Button></>}
    {query.hasNextPage && !query.isFetchNextPageError && <Button type="button" variant="secondary" size="sm" className="min-h-11 justify-self-start"
      disabled={query.isFetching} onClick={() => void query.fetchNextPage()}>Load more orders</Button>}
  </div>;
}
