import { mockMode } from "@/features/onboarding/mock/mode";
import { queryOptions } from "@tanstack/react-query";
import { readPerpsLookup } from "./perps-lookup.js";
import { isReferralCode } from "./affiliate-id";

/** Keep the wallet's result, including no ID, until a registration changes it. */
export function existingAffiliateOptions(address: string | undefined) {
  return queryOptions({
    queryKey: ["existing-perps-affiliate", address?.toLowerCase()] as const,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    queryFn: async () => {
      if (mockMode) return null;
      const params = new URLSearchParams({ address: address! });
      const value = await readPerpsLookup(`/api/perps-referral?${params}`, "Could not check your Dex ID.");
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Could not check your Dex ID.");
      if (!("createdCode" in value) || value.createdCode == null) return null;
      const code = value.createdCode;
      if (typeof code !== "string" || !isReferralCode(code)) throw new Error("Your existing Dex ID is not supported.");
      return code.toUpperCase();
    },
  });
}
