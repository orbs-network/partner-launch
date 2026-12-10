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
  const walletKey = [...analyticsQueryKey, identity.address.toLowerCase(), identity.nonce, workspace?.key ?? "preview", workspace?.revision ?? "preview", partnerId, chainIds];
  const retry = (attempt: number, error: Error) =>
    !(error instanceof AnalyticsRequestError && error.status < 500) && attempt < 1;
  // The stats endpoint independently checks access for every request.
  const queryKey = [...walletKey, "stats", range];
  const stats = useQuery({
    queryKey,
    queryFn: ({ signal }) => fetchAnalytics(identity, range, workspace, signal),
    gcTime: 5 * 60_000,
    staleTime: 0,
    refetchOnMount: "always",
    refetchInterval: query => query.state.error instanceof AnalyticsRequestError && query.state.error.status < 500 ? false : 60_000,
    retry,
  });
  return { stats, queryKey };
}
