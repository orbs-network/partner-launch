import { ChartHelp } from "./ChartHelp";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Skeleton } from "./ui/skeleton";
import { analyticsPanel } from "./AnalyticsPanels";
import { analyticsPreviewHeight } from "./analytics-card-layout";

export function ChartPreview({ title, target, description, children }: { title: string; target: string; description?: string; children: ReactNode }) {
  return <div
    className={cn(analyticsPanel, analyticsPreviewHeight, "relative block py-3 sm:py-3 hover:border-(--muted) focus-within:border-(--focus-ring)")}>
    <div className="mb-1 flex items-center"><h3 className="text-sm font-medium text-(--secondary-text)"><a href={`#${target}`} aria-label={`View full ${title.toLowerCase()} chart`} className="after:absolute after:inset-0">{title}</a></h3><span className="relative z-10 inline-flex"><ChartHelp title={title} note={description} /></span></div>
    {children}
  </div>;
}

export function ChartPreviewSkeleton({ label }: { label: string }) {
  return <div role="status" aria-label={label}>
    <Skeleton className="h-8 w-24" />
    <Skeleton className="mt-2 h-4 w-20" />
    <Skeleton className="mt-1 h-8 w-full" />
  </div>;
}
