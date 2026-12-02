import { useQuery } from "@tanstack/react-query";
import { useAccount } from "wagmi";
import { validateAffiliateId } from "../affiliate-id";

export function useExistingAffiliate() {
  const { address, isConnected } = useAccount();
  return useQuery({
    queryKey: ["existing-perps-affiliate", address?.toLowerCase()],
    enabled: !!address && isConnected,
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const params = new URLSearchParams({ chainId: "42161", address: address! });
      const response = await fetch(`/api/perps-referral?${params}`, { cache: "no-store", signal: AbortSignal.timeout(12_000) });
      const value: unknown = await response.json();
      if (!response.ok || !value || typeof value !== "object") throw new Error("Could not check your affiliate ID.");
      const code = "createdCode" in value && typeof value.createdCode === "string" ? value.createdCode.toLowerCase() : null;
      if (code && validateAffiliateId(code)) throw new Error("Your existing affiliate ID is not supported.");
      return code;
    },
  });
}
