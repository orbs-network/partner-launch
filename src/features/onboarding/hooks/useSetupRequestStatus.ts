import { mockMode } from "../mock/mode";
import { useQuery } from "@tanstack/react-query";
import { activationOptions } from "../activation-query";
import type { SavedSetupRequestReceipt } from "../setup-request-receipt";

/** Callers supply only a receipt verified against its saved setup. */
export function useSetupRequestStatus(receipt?: SavedSetupRequestReceipt, chainIds: number[] = [], appUrl?: string, integrationMode?: "ui" | "api" | null) {
  const options = activationOptions({
    partnerId: receipt?.partnerId, affiliateId: receipt?.affiliateId, local: receipt?.notification !== "telegram" && !receipt?.notificationSkipped,
    chainIds, appUrl, integrationMode, owner: receipt?.ownerWallet,
  });
  const status = useQuery(mockMode ? { ...options, queryKey: ["mock-activation"], queryFn: async () => "pending" as const } : options);
  function refresh() {
    if (receipt || mockMode) void status.refetch({ cancelRefetch: false });
  }
  return { status, refresh, isRefreshing: status.isFetching };
}
