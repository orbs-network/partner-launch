import { useRef, useState, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { BarChart3, RefreshCw } from "lucide-react";
import { AnalyticsSkeleton } from "@/components/AnalyticsSkeleton";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { replaceSearchParam, useSearchLocation } from "@/hooks/useSearchLocation";
import type { SpotRequest } from "../pending-requests/request-record";
import { SpotOrderActivity } from "./SpotOrderActivity";
import { SpotOrderStatuses } from "./SpotOrderStatuses";
import { countSpotStatuses } from "./order-status";
import { fetchSpotAnalytics, SpotAnalyticsError } from "./api";
import { parseSpotAnalyticsRange, spotAnalyticsRanges, type SpotAnalyticsRange } from "./range";

const integer = new Intl.NumberFormat();
const exactCurrency = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 0 });
const compactCurrency = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });

export function SpotAnalytics({ request, navigation }: { request: SpotRequest; navigation?: ReactNode }) {
  const range = parseSpotAnalyticsRange(new URLSearchParams(useSearchLocation()).get("range"));
  const days = spotAnalyticsRanges[range].days;
  const [refreshing, setRefreshing] = useState(false);
  const pointerSelection = useRef(false);
  const [settledRange, setSettledRange] = useState(days);
  const query = useQuery({
    queryKey: ["spot-analytics", request.partnerId, days], enabled: !!request.partnerId,
    queryFn: ({ signal }) => fetchSpotAnalytics(request.partnerId!, days, signal),
    placeholderData: keepPreviousData, staleTime: 30_000, refetchInterval: 60_000,
    retry: (attempt, error) => !(error instanceof SpotAnalyticsError && error.status < 500) && attempt < 1,
  });
  if (!query.isFetching && !query.isPlaceholderData && settledRange !== days) setSettledRange(days);
  function refresh() {
    setRefreshing(true);
    void query.refetch().finally(() => setRefreshing(false));
  }
  const data = query.data;
  const controls = data ? <div className="flex flex-wrap items-center gap-2">
    <Select value={range} onValueChange={value => replaceSearchParam("range", parseSpotAnalyticsRange(value))}>
      <SelectTrigger aria-label="Order activity period" data-focus-style="outline" className="min-w-[170px] rounded-full px-4"><SelectValue /></SelectTrigger>
      <SelectContent onPointerDownCapture={() => { pointerSelection.current = true; }} onCloseAutoFocus={event => { if (pointerSelection.current) event.preventDefault(); pointerSelection.current = false; }}>{(Object.keys(spotAnalyticsRanges) as SpotAnalyticsRange[]).map(value => <SelectItem key={value} value={value}>{spotAnalyticsRanges[value].label}</SelectItem>)}</SelectContent>
    </Select>
    <Button type="button" variant="outline" size="icon" data-focus-style="outline" aria-label="Refresh analytics" title="Refresh analytics" aria-busy={refreshing} className="size-11 min-h-11 rounded-full border border-(--edge) bg-(--control-bg) p-0 text-(--muted) hover:border-(--selected-border) hover:bg-(--control-hover) hover:text-(--link) max-[720px]:size-11" disabled={refreshing} onClick={refresh}><span className={cn("inline-flex items-center justify-center leading-none", refreshing && "animate-spin motion-reduce:animate-none")}><RefreshCw size={17} aria-hidden="true" /></span></Button>
  </div> : null;
  const orders = data?.orders ?? [];
  const statusCounts = countSpotStatuses(orders);
  const priced = orders.filter(order => order.orderValueUsd !== null);
  const placedValue = priced.reduce((sum, order) => sum + order.orderValueUsd!, 0);
  const share = (count: number) => orders.length ? ` · ${percent.format(count / orders.length)}` : "";
  // Failures are the figure a partner most needs to act on, so they are flagged rather than buried in the breakdown.
  const failureRate = orders.length ? statusCounts.failed / orders.length : 0;
  const cards: { label: string; value: string; detail?: string; title?: string; warn?: boolean }[] = [
    { label: "Orders", value: integer.format(orders.length), detail: "Submitted in this period" },
    { label: "Completed", value: integer.format(statusCounts.completed), detail: `Fully filled${share(statusCounts.completed)}` },
    { label: "Failed", value: integer.format(statusCounts.failed), detail: `Did not execute${share(statusCounts.failed)}`, warn: failureRate >= 0.1 },
    { label: "Placed order value", value: priced.length ? (Math.abs(placedValue) < 1000 ? exactCurrency : compactCurrency).format(placedValue) : "—", title: priced.length ? exactCurrency.format(placedValue) : undefined },
  ];
  return <section aria-label="Spot analytics" aria-busy={refreshing || query.isPlaceholderData} className="grid gap-5">
    <div className="flex flex-wrap items-center justify-between gap-3">{navigation}{controls}</div>
    {!request.partnerId ? <Message title="Analytics starts after approval" text="Order activity appears here once the team approves your setup and your Spot configuration is live." />
      : query.isPending || query.isPlaceholderData || (query.isFetching && settledRange !== days) ? <AnalyticsSkeleton product="spot" />
      : !data ? <Message text={query.error instanceof SpotAnalyticsError ? query.error.message : "Spot analytics is temporarily unavailable. Try again."} retry={refresh} />
      : <div className="grid gap-4">
        {query.isError && !query.isFetching ? <p role="alert" className="rounded-xl border border-(--warning-border) bg-(--warning-bg) p-3 text-sm text-(--warning-text)">We couldn’t refresh these figures. Showing the last loaded data.</p> : null}
        <section aria-labelledby="spot-summary-heading" className="grid gap-2">
          <h2 id="spot-summary-heading" className="text-base font-semibold tracking-[-0.2px]">Order activity</h2>
          <dl className="m-0 grid grid-cols-2 gap-3 sm:grid-cols-4">{cards.map(card => <div key={card.label} className={cn("min-w-0 rounded-[20px] border bg-(--surface) p-4 sm:p-5", card.warn ? "border-(--error-border)" : "border-(--edge)")}><dt className="text-[13px] font-medium text-(--muted)">{card.label}</dt><dd className={cn("m-0 mt-2 text-[20px] font-semibold tracking-[-0.4px] tabular-nums wrap-anywhere", card.warn ? "text-(--status-danger)" : "text-(--text)")} title={card.title} aria-label={card.title}>{card.value}</dd>{card.detail ? <dd className="m-0 mt-1 text-[13px] text-(--muted)">{card.detail}</dd> : null}</div>)}</dl>
        </section>
        <SpotOrderStatuses counts={statusCounts} total={orders.length} rangeLabel={spotAnalyticsRanges[range].label} />
        <SpotOrderActivity orders={orders} days={days} rangeLabel={spotAnalyticsRanges[range].label} asOf={data.updatedAt} />
      </div>}
  </section>;
}

function Message({ title = "Spot analytics unavailable", text, retry }: { title?: string; text: string; retry?: () => void }) {
  return <section aria-label="Spot analytics status" className="rounded-[22px] border border-(--edge) bg-(--surface) p-8 text-center"><BarChart3 size={25} className="mx-auto text-(--link)" aria-hidden="true" /><h2 className="mt-4 text-lg font-semibold">{title}</h2><p role="status" className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-(--muted)">{text}</p>{retry ? <Button type="button" variant="secondary" className="mt-4" onClick={retry}>Try again</Button> : null}</section>;
}
