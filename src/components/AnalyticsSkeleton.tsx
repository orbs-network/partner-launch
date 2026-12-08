import { AnalyticsSection, analyticsColumns, analyticsPanel } from "./AnalyticsPanels";
import { analyticsBodyHeight, analyticsPreviewHeight } from "./analytics-card-layout";
import { Skeleton } from "./ui/skeleton";

function CardSkeleton({ size }: { size: keyof typeof analyticsBodyHeight }) {
  return <div className={analyticsPanel + " flex flex-col"}>
    <div className="mb-2 flex min-h-11 items-center justify-between gap-x-3 gap-y-1 max-md:flex-wrap md:pointer-fine:min-h-[34px]">
      <div className="flex min-h-11 items-center max-md:w-full md:min-h-0"><Skeleton className="h-4 w-28" /></div>
      <Skeleton className="h-[50px] w-full md:h-[50px] md:w-32 md:pointer-fine:h-[34px]" />
    </div>
    <div className={analyticsBodyHeight[size] + " flex grow flex-col gap-4 py-2"}>
      <Skeleton className="h-8 w-24" /><Skeleton className="w-full flex-1" />
    </div>
  </div>;
}

export function AnalyticsSkeleton({ product }: { product: "spot" | "perps" }) {
  const spot = product === "spot";
  return <div role="status" aria-label={`Loading ${spot ? "Spot" : "Perps"} analytics`} aria-busy="true">
    <AnalyticsSection title={spot ? "Order activity" : "Trading activity"}>
      <div className={analyticsColumns} aria-hidden="true">
        <CardSkeleton size={spot ? "lead" : "chart"} />
        {spot ? <CardSkeleton size="lead" /> : <div className="@container grid min-w-0 grid-rows-[auto_1fr] gap-4">
          <div className="grid min-w-0 gap-4 @[27rem]:grid-cols-2">
            {[0, 1].map(key =>
              <div key={key} className={analyticsPanel + " " + analyticsPreviewHeight}>
                <Skeleton className="h-4 w-24" /><Skeleton className="mt-3 h-8 w-20" />
              </div>)}
          </div>
          <CardSkeleton size="compact" />
        </div>}
      </div>
    </AnalyticsSection>
  </div>;
}
