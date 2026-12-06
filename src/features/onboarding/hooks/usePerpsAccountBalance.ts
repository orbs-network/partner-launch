import { withTimeout } from "../../../lib/abort-signal.js";
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount } from "wagmi";
import { zeroAddress, type Address, type Hash } from "viem";

function depositUrl(chainId: number, address: Address, hash?: Hash) {
  const params = new URLSearchParams({ chainId: String(chainId), address });
  if (hash) params.set("hash", hash);
  return `/api/perps-account-balance?${params}`;
}

export function perpsAccountBalanceOptions(chainId: number, address: Address, hash?: Hash) {
  return queryOptions({
    networkMode: "always",
    queryKey: ["perps-account-balance", chainId, address.toLowerCase(), hash] as const,
    staleTime: 15_000,
    queryFn: async () => {
      const response = await fetch(depositUrl(chainId, address, hash), { cache: "no-store", signal: withTimeout() });
      const value: unknown = await response.json().catch(() => null);
      if (!response.ok || !value || typeof value !== "object" || !("hasDeposited" in value) || typeof value.hasDeposited !== "boolean")
        throw new Error("Couldn’t read your saved deposit.");
      return { hasDeposited: value.hasDeposited };
    },
  });
}

function retryDelay(count: number) {
  return Math.min(60_000, 5000 * 2 ** Math.min(4, count - 1));
}

export function usePerpsAccountBalance(chainId: number | undefined, enabled = true, hash?: Hash) {
  const { address, isConnected } = useAccount();
  const client = useQueryClient();
  const active = enabled && !!chainId && !!address && isConnected;
  const options = perpsAccountBalanceOptions(chainId ?? 0, address ?? zeroAddress, hash);
  const balance = useQuery({ ...options, enabled: active, retry: 1,
    refetchInterval: ({ state }) => state.status === "error" ? retryDelay(state.errorUpdateCount) : false,
  });
  // Finish recording an interrupted payment using its exact hash. A normal account lookup never registers one.
  const recording = active && !!hash && balance.isSuccess && !balance.data.hasDeposited;
  const receipt = useQuery({
    queryKey: ["record-perps-deposit", chainId, address, hash],
    enabled: recording,
    retry: false,
    queryFn: async () => {
      if (!chainId || !address || !hash) throw new Error("Missing deposit details.");
      const response = await fetch(depositUrl(chainId, address, hash), { method: "POST", signal: withTimeout() });
      const result = await response.json().catch(() => null);
      if (response.status === 202 && result?.pending === true) return "pending";
      if (!response.ok || result?.recorded !== true) throw new Error("Couldn’t record your deposit.");
      await client.invalidateQueries({ queryKey: options.queryKey, exact: true });
      return "recorded";
    },
    refetchInterval: ({ state }) => state.status === "error" ? retryDelay(state.errorUpdateCount) : state.data === "pending" ? 5000 : false,
  });
  return { balance, recording, recordingFailed: recording && receipt.isError };
}
