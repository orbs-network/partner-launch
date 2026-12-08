import type { useAnalyticsLocation } from "../location";
import { analyticsViews } from "../location";
import { RANGE_LABELS } from "../../../../vendor/partner-analytics/lib/analytics-range";
import { cn } from "@/lib/utils";
import { AnalyticsPeriods } from "@/components/AnalyticsPeriodControls";
import { navigateWithinApp } from "@/hooks/useSearchLocation";
import { selectableAnalyticsRanges } from "@/lib/analytics-range";

const periods = selectableAnalyticsRanges.map(key => ({ key, label: RANGE_LABELS[key] }));
const viewLabels = { overview: "Overview", live: "Live", charts: "Charts" };

export function AnalyticsFilters({ location }: { location: ReturnType<typeof useAnalyticsLocation> }) {
  const { range, view, change, href } = location;
  return (
    <section aria-label="Analytics filters" className="my-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4 border-b border-(--edge)">
      <nav aria-label="Analytics views" className="flex gap-1 max-[640px]:order-2">
        {analyticsViews.map((option) => (
          <a key={option} href={href({ tab: option })} onClick={navigateWithinApp} aria-current={view === option ? "page" : undefined} className={cn(
            "min-h-11 border-b-2 px-4 py-3 text-sm font-medium transition-colors max-[370px]:px-3",
            view === option ? "border-(--link) text-(--link)" : "border-transparent text-(--muted) hover:text-(--text)",
          )}>{viewLabels[option]}</a>
        ))}
      </nav>
      <div className="mb-2">
        <AnalyticsPeriods label="Time range" options={periods} range={range} onChange={value => change({ range: value })} disabled={view === "live"} />
      </div>
    </section>
  );
}
