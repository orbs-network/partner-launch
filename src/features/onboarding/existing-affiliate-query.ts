import { queryOptions } from "@tanstack/react-query";
import { withTimeout } from "../../lib/abort-signal.js";
import { validateAffiliateId } from "./affiliate-id";

/** Keep the wallet's result, including no ID, until a registration changes it. */
export function existingAffiliateOptions(address: string | undefined, chainId: number | undefined) {
  return queryOptions({
    queryKey: ["existing-perps-affiliate", address?.toLowerCase(), chainId] as const,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: 1,
    queryFn: async () => {
      const params = new URLSearchParams({ chainId: String(chainId), address: address! });
      const response = await fetch(`/api/perps-referral?${params}`, { cache: "no-store", signal: withTimeout() });
      const value: unknown = await response.json();
      if (!response.ok || !value || typeof value !== "object" || Array.isArray(value)) throw new Error("Could not check your Dex ID.");
      if (!("createdCode" in value) || value.createdCode == null) return null;
      const code = value.createdCode;
      if (typeof code !== "string" || validateAffiliateId(code)) throw new Error("Your existing Dex ID is not supported.");
      return code.toUpperCase();
    },
  });
}
