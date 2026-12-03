import { withTimeout } from "../../../lib/abort-signal.js";
import { confirmedPerpsChainId } from "../state/draft";
import { useQuery } from "@tanstack/react-query";
import { useAccount } from "wagmi";
import { useOnboardingStore } from "../store";
import { validateAffiliateId } from "../affiliate-id";

export function useExistingAffiliate() {
  const { address, isConnected } = useAccount();
  const chainId = useOnboardingStore(confirmedPerpsChainId);
  return useQuery({
    queryKey: ["existing-perps-affiliate", address?.toLowerCase(), chainId],
    enabled: !!address && isConnected && !!chainId,
    staleTime: 30_000,
    retry: false,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({ chainId: String(chainId), address: address! });
      const response = await fetch(`/api/perps-referral?${params}`, { cache: "no-store", signal: withTimeout(signal) });
      const value: unknown = await response.json();
      if (!response.ok || !value || typeof value !== "object") throw new Error("Could not check your Affiliate ID.");
      const code = "createdCode" in value && typeof value.createdCode === "string" ? value.createdCode : null;
      if (code && validateAffiliateId(code)) throw new Error("Your existing Affiliate ID is not supported.");
      return code?.toUpperCase() ?? null;
    },
  });
}
