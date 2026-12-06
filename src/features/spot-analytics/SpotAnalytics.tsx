import type { ReactNode } from "react";
import { AnalyticsRefresh } from "@/components/AnalyticsRangeCard";
import type { AnalyticsSource } from "@/hooks/useAnalyticsPeriodData";
import type { SpotRequest } from "../pending-requests/request-record";
import { SpotOrderActivity } from "./SpotOrderActivity";
import { fetchSpotAnalytics, SpotAnalyticsError } from "./api";
import { summarizeOrders, type OrderActivity } from "./order-activity";

export function SpotAnalytics({ request, navigation }: { request: SpotRequest; navigation?: ReactNode }) {
  const partnerId = request.partnerId;
  if (!partnerId) return <section aria-label="Spot analytics" className="grid gap-5">{navigation}
    <div className="rounded-xl border border-(--edge) bg-(--surface) p-6"><h2 className="text-lg font-semibold">Analytics starts after approval</h2>
      <p className="mt-2 text-sm text-(--muted)">Order activity appears once your Spot configuration is live.</p></div>
  </section>;
  const source: AnalyticsSource<OrderActivity> = {
    key: ["spot-analytics", partnerId],
    read: async (range, signal) => {
      const data = await fetchSpotAnalytics(partnerId, range, signal);
      return summarizeOrders(data.orders, data.window);
    },
    staleTime: 30_000,
    retry: (attempt, error) => !(error instanceof SpotAnalyticsError && error.status < 500) && attempt < 1,
  };
  return <section aria-label="Spot analytics" className="grid gap-4">
    <div className="flex flex-wrap items-center justify-between gap-3">{navigation}<AnalyticsRefresh scope={source.key} /></div>
    <SpotOrderActivity source={source} />
  </section>;
}
