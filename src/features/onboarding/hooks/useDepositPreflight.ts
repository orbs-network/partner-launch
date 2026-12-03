import { queryOptions, useQuery } from "@tanstack/react-query";
import { useAccount, useConfig } from "wagmi";
import type { Config } from "wagmi";
import type { Address } from "viem";
import { fetchDepositPreflight } from "../perps-deposit";

export function depositPreflightOptions(config: Config, chainId: number, address: Address) {
  return queryOptions({
    queryKey: ["perps-deposit-preflight", chainId, address.toLowerCase()] as const,
    queryFn: ({ client }) => fetchDepositPreflight(client, config, chainId, address),
    staleTime: 30_000,
    retry: 1,
  });
}

/** Fetch balance and allowance while the user is still completing setup. */
export function useDepositPreflight(chainId: number | undefined) {
  const config = useConfig();
  const { address, status } = useAccount();
  return useQuery({
    ...depositPreflightOptions(config, chainId ?? 0, address ?? "0x0000000000000000000000000000000000000000"),
    enabled: !!chainId && !!address && status === "connected",
    refetchInterval: 15_000,
  });
}
