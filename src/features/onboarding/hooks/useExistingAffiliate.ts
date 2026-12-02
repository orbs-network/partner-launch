import { useQuery } from "@tanstack/react-query";
import { useAccount } from "wagmi";
import { useOnboardingStore } from "../store";
import { validateAffiliateId } from "../affiliate-id";

export function useExistingAffiliate() {
  const { address, isConnected } = useAccount();
  const chainIds = useOnboardingStore(state => state.chainIds);
  const chainId = chainIds.length === 1 ? chainIds[0] : undefined;
  return useQuery({
    queryKey: ["existing-perps-affiliate", address?.toLowerCase(), chainId],
    enabled: !!address && isConnected && !!chainId,
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const params = new URLSearchParams({ chainId: String(chainId), address: address! });
      const response = await fetch(`/api/perps-referral?${params}`, { cache: "no-store", signal: AbortSignal.timeout(12_000) });
      const value: unknown = await response.json();
      if (!response.ok || !value || typeof value !== "object") throw new Error("Could not check your affiliate ID.");
      const code = "createdCode" in value && typeof value.createdCode === "string" ? value.createdCode.toLowerCase() : null;
      if (code && validateAffiliateId(code)) throw new Error("Your existing affiliate ID is not supported.");
      return code;
    },
  });
}
