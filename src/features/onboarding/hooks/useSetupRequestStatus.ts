import { useQuery } from "@tanstack/react-query";
import { activationOptions } from "../activation-query";
import type { SavedSetupRequestReceipt } from "../setup-request-receipt";

/** Callers supply only a receipt verified against its saved setup. */
export function useSetupRequestStatus(receipt?: SavedSetupRequestReceipt, chainIds: number[] = [], appUrl?: string, integrationMode?: "ui" | "api" | null) {
  const status = useQuery(activationOptions({
    partnerId: receipt?.partnerId, affiliateId: receipt?.affiliateId, local: receipt?.notification !== "telegram",
    chainIds, appUrl, integrationMode, owner: receipt?.ownerWallet,
  }));
  function refresh() {
    if (receipt) void status.refetch({ cancelRefetch: false });
  }
  return { status, refresh, isRefreshing: status.isFetching };
}
