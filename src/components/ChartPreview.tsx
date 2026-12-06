import type { ReactNode } from "react";
import { Skeleton } from "./ui/skeleton";
import { analyticsPanel } from "./AnalyticsPanels";

export function ChartPreview({ title, target, children }: { title: string; target: string; children: ReactNode }) {
  return <a href={`#${target}`} aria-label={`View full ${title.toLowerCase()} chart`}
    className={analyticsPanel + " block hover:border-(--muted) focus-visible:outline-2 focus-visible:outline-(--focus-ring)"}>
    <h3 className="mb-2 text-sm font-medium text-(--secondary-text)">{title}</h3>
    {children}
  </a>;
}

export function ChartPreviewSkeleton({ label }: { label: string }) {
  return <div role="status" aria-label={label}>
    <Skeleton className="h-8 w-24" />
    <Skeleton className="mt-2 h-4 w-20" />
    <Skeleton className="mt-3 h-12 w-full" />
  </div>;
}
