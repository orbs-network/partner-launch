import { lazy, Suspense, type ReactNode } from "react";
import { AnalyticsSkeleton } from "@/components/AnalyticsSkeleton";
import type { PartnerActivationStatus } from "../onboarding/registry-status";
import type { SpotRequest, PerpsRequest } from "./request-record";

const SpotAnalytics = lazy(() => import("../spot-analytics/SpotAnalytics").then(module => ({ default: module.SpotAnalytics })));
const PerpsAnalytics = lazy(() => import("../perps-analytics/PerpsAnalytics").then(module => ({ default: module.PerpsAnalytics })));

/**
 * Perps analytics read the DEX ID's published referrals, which exist only after registration. Until then explain when
 * data starts instead of requesting analytics that can only fail.
 */
export function SetupAnalytics({ request, navigation, registration, checkingRegistration = false }: {
  request: (Pick<SpotRequest, "kind" | "feesWallet" | "partnerId"> & Partial<Pick<SpotRequest, "status">>) | Pick<PerpsRequest, "kind" | "affiliateId" | "partnerId" | "chainIds">;
  navigation?: ReactNode;
  registration?: PartnerActivationStatus;
  checkingRegistration?: boolean;
}) {
  if (request.kind === "spot") return <Suspense fallback={<div className="grid gap-5">{navigation}<AnalyticsSkeleton product="spot" /></div>}><SpotAnalytics request={request} navigation={navigation} /></Suspense>;
  if (request.affiliateId && checkingRegistration) return <div className="grid gap-5">{navigation}<AnalyticsSkeleton product="perps" /></div>;
  if (request.affiliateId && registration === "pending") return <section aria-label="Perps analytics" className="grid gap-4">
    {navigation}
    <div role="status" className="rounded-xl border border-(--edge) bg-(--surface) p-6">
      <h2 className="text-lg font-semibold">Analytics start once your Dex ID is approved.</h2>
      <p className="mt-2 text-sm leading-relaxed text-(--muted)">After the Orbs team registers your Dex ID, trading volume, fees and traders from your DEX appear here.</p>
    </div>
  </section>;
  return <Suspense fallback={<div className="grid gap-5">{navigation}<AnalyticsSkeleton product="perps" /></div>}><PerpsAnalytics request={request} navigation={navigation} /></Suspense>;
}
