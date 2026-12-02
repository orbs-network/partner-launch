import { skipToken, useQuery } from "@tanstack/react-query";
import type { PerpsRequest } from "./request-record";
import { fetchEnabledChainIds } from "../onboarding/registry-status";
import { fetchAffiliateStatus, fetchApiAffiliateStatus } from "../onboarding/affiliate-status";

export function useRegistryStatus(request: PerpsRequest | undefined) {
  const partnerId = request?.notification === "telegram" ? request.partnerId : undefined;
  const affiliateId = request?.affiliateId;
  const query = useQuery({
    queryKey: ["pending-request-registry", partnerId, affiliateId, request?.integrationMode, request?.chainIds, request?.integrationMode === "api" ? undefined : request?.appUrl],
    queryFn: partnerId ? async ({ signal }) => {
      return affiliateId ? request?.integrationMode === "api" ? fetchApiAffiliateStatus(affiliateId, request.chainIds, signal) : fetchAffiliateStatus(affiliateId, request?.appUrl, signal) : fetchEnabledChainIds(partnerId, signal);
    } : skipToken,
    refetchInterval: 60_000,
    retry: 1,
    staleTime: 20_000,
  });
  const data = query.data;
  const ready = !!request && !!data && (Array.isArray(data) ? request.chainIds.every(id => data.includes(id)) : data.active);
  const approved = !!query.data && !Array.isArray(query.data) && query.data.approved;
  return { ...query, ready, approved, eligible: !!partnerId };
}
