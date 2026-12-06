import { AnalyticsSection, analyticsColumns, analyticsPanel } from "./AnalyticsPanels";
import { Skeleton } from "./ui/skeleton";

export function AnalyticsSkeleton({ product }: { product: "spot" | "perps" }) {
  return <div role="status" aria-label={`Loading ${product === "spot" ? "Spot" : "Perps"} analytics`} aria-busy="true">
    <AnalyticsSection title={product === "spot" ? "Order activity" : "Trading activity"}>
      <div className={analyticsColumns} aria-hidden="true">
        <div className={analyticsPanel}><Skeleton className="h-4 w-28" /><Skeleton className="mt-3 h-8 w-24" /><Skeleton className="mt-5 h-48 w-full" /></div>
        <div className="grid grid-cols-2 content-start gap-3">
          {[0, 1].map(key => <div key={key} className={analyticsPanel}><Skeleton className="h-4 w-20 max-w-full" /><Skeleton className="mt-3 h-7 w-16 max-w-full" /></div>)}
          <div className={`${analyticsPanel} col-span-2`}><Skeleton className="h-4 w-28" /><Skeleton className="mt-4 h-20 w-full" /></div>
        </div>
      </div>
    </AnalyticsSection>
  </div>;
}
