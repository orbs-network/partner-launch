import { withTimeout } from "@/lib/abort-signal";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { useAccount } from "wagmi";
import type { Address } from "viem";

export function perpsAccountBalanceOptions(chainId: number, address: Address) {
  return queryOptions({
    queryKey: ["perps-account-balance", chainId, address.toLowerCase()] as const,
    staleTime: 15_000,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({ chainId: String(chainId), address });
      const response = await fetch(`/api/perps-account-balance?${params}`, { cache: "no-store", signal: withTimeout(signal, 15_000) });
      const value: unknown = await response.json().catch(() => null);
      if (!response.ok || !value || typeof value !== "object" || !("hasBalance" in value) || typeof value.hasBalance !== "boolean") throw new Error("Couldn’t check your Perps balance. Try again.");
      return value.hasBalance;
    },
  });
}

export function usePerpsAccountBalance(chainId: number | undefined, enabled = true) {
  const { address, isConnected } = useAccount();
  return useQuery({ ...perpsAccountBalanceOptions(chainId ?? 0, address ?? "0x0000000000000000000000000000000000000000"), enabled: enabled && !!chainId && !!address && isConnected, retry: false });
}
