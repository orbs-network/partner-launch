import { queryOptions, skipToken } from "@tanstack/react-query";
import { fetchAffiliateStatus, fetchApiAffiliateStatus } from "./affiliate-status";
import { fetchEnabledChainIds, mockActivationStatus, type PartnerActivationStatus } from "./registry-status";

interface ActivationScope {
  partnerId?: string;
  affiliateId?: string;
  chainIds?: readonly number[];
  integrationMode?: "ui" | "api" | null;
  appUrl?: string;
  owner?: string;
  local?: boolean;
}

export function activationOptions({ partnerId, affiliateId, chainIds = [], integrationMode, appUrl, owner, local = false }: ActivationScope) {
  const api = integrationMode === "api";
  const networks = [...new Set(chainIds)].sort((a, b) => a - b);
  const queryKey = local ? ["activation", "local", partnerId] :
    affiliateId ? ["activation", "affiliate", affiliateId.toUpperCase(), owner?.toLowerCase(), networks, api ? null : appUrl ?? null, api ? "api" : "ui"] :
      ["activation", "partner", partnerId, networks];
  async function readStatus(id: string, signal: AbortSignal): Promise<PartnerActivationStatus> {
    if (local) return mockActivationStatus(id);
    if (affiliateId) {
      const status = api ? await fetchApiAffiliateStatus(affiliateId, networks, signal, owner) : await fetchAffiliateStatus(affiliateId, appUrl, signal, networks.length === 1 ? networks[0] : undefined, owner);
      if (status.accessUnavailable) return "access-unavailable";
      return status.active ? "active" : status.registered ? "registered" : "pending";
    }
    const enabled = await fetchEnabledChainIds(id, signal);
    return networks.length && networks.every(id => enabled.includes(id)) ? "active" : "unconfirmed";
  }
  return queryOptions({
    queryKey,
    queryFn: partnerId ? ({ signal }) => readStatus(partnerId, signal) : skipToken,
    retry: 1,
    staleTime: 20_000,
    refetchInterval: query => !partnerId || local ? false : query.state.data === "active" && !query.state.error ? 300_000 : 60_000,
  });
}
