import { useQuery } from "@tanstack/react-query";
import { analyticsScope } from "@/config/analytics";
import type { WorkspaceContext } from "@/types/workspace";
import type { AnalyticsIdentity } from "./api";
import type { AnalyticsRange } from "../../../vendor/partner-analytics/lib/analytics-range";
import { AnalyticsRequestError, fetchAnalytics } from "./api";

export const analyticsQueryKey = ["portal-analytics"] as const;

export function useAnalytics(identity: AnalyticsIdentity, range: AnalyticsRange, workspace?: WorkspaceContext) {
  const partnerId = workspace === undefined ? analyticsScope.partnerId : workspace.partnerId;
  const chainIds = workspace === undefined ? [analyticsScope.chainId] : workspace.chainIds.map(String);
  const walletKey = [...analyticsQueryKey, identity.address.toLowerCase(), "nonce" in identity ? identity.nonce : "connected", workspace?.key ?? "preview", workspace?.revision ?? "preview", partnerId, chainIds];
  const retry = (attempt: number, error: Error) =>
    !(error instanceof AnalyticsRequestError && error.status < 500) && attempt < 1;
  // The stats endpoint independently checks access for every request.
  const stats = useQuery({
    queryKey: [...walletKey, "stats", range],
    queryFn: ({ signal }) => fetchAnalytics(identity, range, signal, workspace),
    gcTime: 5 * 60_000,
    staleTime: 0,
    refetchOnMount: "always",
    refetchInterval: query => query.state.error instanceof AnalyticsRequestError && query.state.error.status < 500 ? false : 60_000,
    retry,
  });
  return { stats };
}
