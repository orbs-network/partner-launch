import { queryOptions } from "@tanstack/react-query";
import { getAddress, isAddress, type Address } from "viem";
import { readPerpsLookup } from "./perps-lookup.js";

export interface DepositTarget { chainId: number; rollup: Address; token: Address; decimals: number }

export function depositTargetOptions(chainId: number) {
  return queryOptions({
    queryKey: ["perps-deposit-target", chainId] as const,
    queryFn: ({ signal }) => targetFor(chainId, signal),
    staleTime: "static",
    gcTime: Infinity,
    retry: false,
  });
}

async function targetFor(chainId: number, signal: AbortSignal): Promise<DepositTarget> {
  const value = await readPerpsLookup(`/api/perps-deposit-target?chainId=${chainId}`, "Perps deposit configuration is unavailable for this network.", signal);
  if (!value || typeof value !== "object" || !("chainId" in value) || value.chainId !== chainId || !("rollup" in value) || typeof value.rollup !== "string" || !isAddress(value.rollup) || !("token" in value) || typeof value.token !== "string" || !isAddress(value.token) || !("decimals" in value) || typeof value.decimals !== "number" || !Number.isInteger(value.decimals) || value.decimals < 0 || value.decimals > 18) throw new Error("Invalid Perps deposit configuration.");
  return { chainId, rollup: getAddress(value.rollup), token: getAddress(value.token), decimals: value.decimals };
}
