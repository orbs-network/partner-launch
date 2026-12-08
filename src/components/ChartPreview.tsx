import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Skeleton } from "./ui/skeleton";
import { analyticsPanel } from "./AnalyticsPanels";
import { analyticsPreviewHeight } from "./analytics-card-layout";

export function ChartPreview({ title, target, description, children }: { title: string; target: string; description?: string; children: ReactNode }) {
  return <a href={`#${target}`} title={description} aria-description={description} aria-label={`View full ${title.toLowerCase()} chart`}
    className={cn(analyticsPanel, analyticsPreviewHeight, "block py-3 sm:py-3 hover:border-(--muted) focus-visible:outline-2 focus-visible:outline-(--focus-ring)")}>
    <h3 className="mb-1 text-sm font-medium text-(--secondary-text)">{title}</h3>
    {children}
  </a>;
}

export function ChartPreviewSkeleton({ label }: { label: string }) {
  return <div role="status" aria-label={label}>
    <Skeleton className="h-8 w-24" />
    <Skeleton className="mt-2 h-4 w-20" />
    <Skeleton className="mt-1 h-8 w-full" />
  </div>;
}
