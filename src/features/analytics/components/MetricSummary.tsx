import { AnalyticsSection } from "@/components/AnalyticsPanels";
import { Info } from "lucide-react";
import { METRIC_HELP, formatCurrency, formatNumber, formatPercent } from "../reference";
import type { AnalyticsTotals } from "../reference";

export interface SummaryMetric {
  key: keyof AnalyticsTotals;
  label: string;
  format: "currency" | "number" | "percent";
}

export function MetricSummary({ title, totals, metrics }: {
  title: string;
  totals: AnalyticsTotals;
  metrics: readonly SummaryMetric[];
}) {
  return (
    <AnalyticsSection title={title}>
      <dl className="grid grid-cols-2 gap-y-5 py-1 sm:grid-cols-4">
        {metrics.map(({ key, label, format }) => (
          <div key={key} className="relative min-w-0 border-(--edge) px-4 even:border-l sm:border-l sm:nth-[4n+1]:border-l-0">
            <dt className="flex min-h-8 items-start justify-between gap-2 text-[13px] leading-relaxed text-(--muted)">
              <span>{label}</span>
              <details className="group shrink-0">
                <summary className="cursor-pointer list-none rounded-sm text-(--muted) hover:text-(--link) [&::-webkit-details-marker]:hidden">
                  <Info size={16} aria-hidden="true" /><span className="sr-only">About {label}</span>
                </summary>
                <p className="absolute top-10 right-2 left-2 z-10 rounded-xl border border-(--edge) bg-(--surface) p-3 text-xs leading-relaxed text-(--secondary-text) shadow-lg">{METRIC_HELP[key]}</p>
              </details>
            </dt>
            <dd className="m-0 mt-1 text-[26px] leading-tight font-medium tracking-[-0.7px] tabular-nums wrap-anywhere" title={String(totals[key])}>
              {format === "currency" ? formatCurrency(totals[key], true) : format === "percent" ? formatPercent(totals[key]) : formatNumber(totals[key])}
            </dd>
          </div>
        ))}
      </dl>
    </AnalyticsSection>
  );
}
