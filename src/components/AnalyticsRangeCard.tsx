import { ChartHelp } from "./ChartHelp";
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { replaceSearchParam, useSearchLocation } from "@/hooks/useSearchLocation";
import { isPreset, parseAnalyticsRange, type AnalyticsRange as Range } from "@/lib/analytics-range";
import { usePeriodData, type AnalyticsSource } from "@/hooks/useAnalyticsPeriodData";
import { analyticsPanel } from "./AnalyticsPanels";
import { analyticsBodyHeight } from "./analytics-card-layout";
import { FullscreenChart } from "./FullscreenChart";
import { Skeleton } from "./ui/skeleton";

import { ChartStyles, ChartPeriods, type ChartType } from "./AnalyticsChartTools";
import { userErrorMessage } from "@/lib/error-message";

const refreshedAt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function AnalyticsRefresh({ scope }: { scope: readonly unknown[] }) {
  const client = useQueryClient();
  const fetching = useIsFetching({ queryKey: scope }) > 0;
  return <button type="button" aria-label="Refresh analytics" title="Refresh analytics" disabled={fetching} aria-busy={fetching}
    onClick={() => void client.refetchQueries({ queryKey: scope, type: "active" })}
    className="grid size-11 appearance-none place-items-center rounded-lg border-0 bg-transparent text-(--muted) hover:bg-(--soft) hover:text-(--text) focus-visible:outline-2 focus-visible:outline-(--focus-ring) disabled:opacity-50">
    <RefreshCw className={fetching ? "motion-safe:animate-spin" : undefined} size={15} aria-hidden="true" />
  </button>;
}

export function AnalyticsRangeCard<T>({ source, periodKey, title, chart, selectableStyle = false, expandable = true, size = "chart", children }: {
  source: AnalyticsSource<T>; periodKey: string; title: string | ((data?: T) => string);
  size?: keyof typeof analyticsBodyHeight;
  selectableStyle?: boolean;
  expandable?: boolean;
  chart?: ChartType | ((data?: T) => ChartType);
  children: (data: T, range: Range, type: ChartType) => ReactNode;
}) {
  const id = useId();
  const params = new URLSearchParams(useSearchLocation());
  const param = `range-${periodKey}`;
  const range = parseAnalyticsRange(params.get(param) ?? params.get("range"));
  const query = usePeriodData(source, range);
  const bodyRef = useRef<HTMLDivElement>(null);
  const loaded = query.data !== undefined;
  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body || !loaded) return;
    // A wrapped legend or a populated ranking can exceed the initial reservation.
    const rememberHeight = () => body.style.setProperty("--loaded-body-height", body.offsetHeight + "px");
    rememberHeight();
    const observer = new ResizeObserver(rememberHeight);
    observer.observe(body);
    return () => observer.disconnect();
  }, [loaded]);
  const heading = typeof title === "string" ? title : title(query.data);
  const [choice, setChoice] = useState<ChartType>();
  const type = choice ?? (typeof chart === "function" ? chart(query.data) : chart) ?? "Bar";
  const note = query.data && source.scopeNote?.(query.data);
  const controls = <>
    {selectableStyle && <ChartStyles title={heading} value={type} onChange={setChoice} />}
    <ChartPeriods title={heading} range={range} onChange={value => replaceSearchParam(param, value)} />
  </>;
  const body = <>
    {!isPreset(range) && <p className="mb-2 text-right text-xs text-(--muted)">{range.replace("..", " – ")} UTC</p>}
    {query.isRefetchError && <p role="status" className="mb-3 text-[13px] text-(--warning-text)">
      Couldn’t refresh. Showing data from <time dateTime={new Date(query.dataUpdatedAt).toISOString()}>{refreshedAt.format(query.dataUpdatedAt)}</time>.
    </p>}
    {query.data !== undefined ? children(query.data, range, type) : query.isError ? (
      <div role="alert" className="py-4 text-sm text-(--muted)">
        <p>{userErrorMessage(query.error, "Couldn’t load this chart. Try again.")}</p>
        <button type="button" className="min-h-11 border-0 bg-transparent px-0 font-medium text-(--link) hover:underline" onClick={() => void query.refetch()}>Try again</button>
      </div>
    ) : (
      <div role="status" aria-label={`Loading ${heading}`} className="flex flex-1 flex-col gap-4 py-2">
        <Skeleton className="h-8 w-28" />
        <Skeleton className="min-h-12 w-full flex-1" />
      </div>
    )}
  </>;
  return <section aria-labelledby={id} aria-description={note || undefined} className={analyticsPanel + " flex flex-col"}>
    <header className="mb-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1.5 gap-y-1 md:flex md:flex-wrap md:gap-y-2">
      <div className="flex min-w-0 items-center md:mr-auto"><h3 id={id} className="text-sm font-medium leading-snug text-(--secondary-text)">{heading}</h3><ChartHelp title={heading} note={note || undefined} /></div>
      <div className="col-span-2 row-start-2 flex min-w-0 flex-wrap items-center gap-1.5">
        {controls}
      </div>
      {expandable && <div className="col-start-2 row-start-1">
        <FullscreenChart title={heading} description={note || undefined} controls={controls}>{body}</FullscreenChart>
      </div>}
    </header>
    <div ref={bodyRef} className={`flex grow flex-col ${analyticsBodyHeight[size]}`}
      style={query.isPending ? { height: "var(--loaded-body-height)" } : undefined}>
      {body}
    </div>
  </section>;
}
