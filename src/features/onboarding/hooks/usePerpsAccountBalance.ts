import { withTimeout } from "../../../lib/abort-signal.js";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { useAccount } from "wagmi";
import type { Address } from "viem";

export function perpsAccountBalanceOptions(chainId: number, address: Address) {
  return queryOptions({
    networkMode: "always",
    queryKey: ["perps-account-balance", chainId, address.toLowerCase()] as const,
    staleTime: 15_000,
    // Keep the read in the query cache across step changes. The API bounds its upstream request.
    queryFn: async () => {
      const params = new URLSearchParams({ chainId: String(chainId), address });
      const response = await fetch(`/api/perps-account-balance?${params}`, { cache: "no-store", signal: withTimeout() });
      const value: unknown = await response.json().catch(() => null);
      if (!response.ok || !value || typeof value !== "object" || !("hasBalance" in value) || typeof value.hasBalance !== "boolean" ||
          !("hasDeposited" in value) || typeof value.hasDeposited !== "boolean") throw new Error("Couldn’t check your Perps deposit history. Check your connection and try again.");
      return value.hasDeposited || value.hasBalance;
    },
  });
}

export function usePerpsAccountBalance(chainId: number | undefined, enabled = true) {
  const { address, isConnected } = useAccount();
  return useQuery({ ...perpsAccountBalanceOptions(chainId ?? 0, address ?? "0x0000000000000000000000000000000000000000"), enabled: enabled && !!chainId && !!address && isConnected, retry: false });
}
