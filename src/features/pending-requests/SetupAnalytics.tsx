import { lazy, Suspense, type ReactNode } from "react";
import { AnalyticsSkeleton } from "@/components/AnalyticsSkeleton";
import type { PendingRequest } from "./request-record";

const SpotAnalytics = lazy(() => import("../spot-analytics/SpotAnalytics").then(module => ({ default: module.SpotAnalytics })));
const PerpsAnalytics = lazy(() => import("../perps-analytics/PerpsAnalytics").then(module => ({ default: module.PerpsAnalytics })));

export function SetupAnalytics({ request, navigation }: { request: PendingRequest; navigation?: ReactNode }) {
  if (request.kind === "spot") return <Suspense fallback={<div className="grid gap-5">{navigation}<AnalyticsSkeleton product="spot" /></div>}><SpotAnalytics request={request} navigation={navigation} /></Suspense>;
  return <Suspense fallback={<div className="grid gap-5">{navigation}<AnalyticsSkeleton product="perps" /></div>}><PerpsAnalytics request={request} navigation={navigation} /></Suspense>;
}
