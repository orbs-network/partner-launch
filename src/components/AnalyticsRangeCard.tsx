import { useId, useState, type ReactNode } from "react";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { replaceSearchParam, useSearchLocation } from "@/hooks/useSearchLocation";
import { isPreset, parseAnalyticsRange, type AnalyticsRange as Range } from "@/lib/analytics-range";
import { usePeriodData, type AnalyticsSource } from "@/hooks/useAnalyticsPeriodData";
import { analyticsPanel } from "./AnalyticsPanels";
import { Skeleton } from "./ui/skeleton";

import { ChartStyles, ChartPeriods, type ChartType } from "./AnalyticsChartTools";

export function AnalyticsRefresh({ scope }: { scope: readonly unknown[] }) {
  const client = useQueryClient();
  const fetching = useIsFetching({ queryKey: scope }) > 0;
  return <button type="button" aria-label="Refresh analytics" title="Refresh analytics" disabled={fetching}
    onClick={() => void client.refetchQueries({ queryKey: scope, type: "active" })}
    className="grid size-11 appearance-none place-items-center rounded-lg border-0 bg-transparent text-(--muted) hover:bg-(--soft) hover:text-(--text) focus-visible:outline-2 focus-visible:outline-(--focus-ring) disabled:opacity-50">
    <RefreshCw size={15} aria-hidden="true" />
  </button>;
}

export function AnalyticsRangeCard<T>({ source, periodKey, title, chart, children }: {
  source: AnalyticsSource<T>; periodKey: string; title: string | ((data?: T) => string);
  chart?: ChartType | ((data?: T) => ChartType);
  children: (data: T, range: Range, type: ChartType) => ReactNode;
}) {
  const id = useId();
  const params = new URLSearchParams(useSearchLocation());
  const param = `range-${periodKey}`;
  const range = parseAnalyticsRange(params.get(param) ?? params.get("range"));
  const query = usePeriodData(source, range);
  const heading = typeof title === "string" ? title : title(query.data);
  const [choice, setChoice] = useState<ChartType>();
  const type = choice ?? (typeof chart === "function" ? chart(query.data) : chart) ?? "Bar";
  const note = query.data && source.scopeNote?.(query.data);
  return <section aria-labelledby={id} className={analyticsPanel + " flex flex-col"}>
    <header className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <h3 id={id} className="min-w-0 text-sm font-medium leading-snug text-(--secondary-text)">{heading}</h3>
      <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1.5">
        {chart && <ChartStyles title={heading} value={type} onChange={setChoice} />}
        <ChartPeriods title={heading} range={range} onChange={value => replaceSearchParam(param, value)} />
      </div>
    </header>
    {!isPreset(range) && <p className="mb-2 text-right text-xs text-(--muted)">{range.replace("..", " – ")} UTC</p>}
    {query.data !== undefined ? <>
      {note && <p className="mb-2 text-xs leading-relaxed text-(--muted)">{note}</p>}
      {query.isError && <p role="status" className="text-xs text-(--warning-text)">Refresh failed. Showing the last available figures.</p>}
      {children(query.data, range, type)}
    </> : query.isError ? (
      <div role="alert" className="py-4 text-sm text-(--muted)">
        <p>{query.error.message}</p>
        <button type="button" className="min-h-11 border-0 bg-transparent px-0 font-medium text-(--link) hover:underline" onClick={() => void query.refetch()}>Try again</button>
      </div>
    ) : (
      <div role="status" aria-label={`Loading ${heading}`}>
        <Skeleton className="mt-2 h-8 w-28" />
        <Skeleton className="mt-4 h-24 w-full" />
      </div>
    )}
  </section>;
}
