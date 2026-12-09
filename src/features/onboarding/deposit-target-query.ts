import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { getAddress, isAddress, type Address } from "viem";
import { withTimeout } from "../../lib/abort-signal.js";
import { readPerpsLookup } from "./perps-lookup.js";

export interface DepositTarget { chainId: number; rollup: Address; token: Address; decimals: number }
export interface RecordedDepositTarget extends DepositTarget { expiresAt: number }

// Limit how long an in-progress wallet flow may use its preflight configuration.
export const DEPOSIT_TARGET_MAX_AGE_MS = 55 * 60_000;

export function depositTargetOptions(chainId: number) {
  return queryOptions({
    queryKey: ["perps-deposit-target", chainId] as const,
    queryFn: async ({ signal }): Promise<RecordedDepositTarget> => {
      const expiresAt = Date.now() + DEPOSIT_TARGET_MAX_AGE_MS;
      const target = await targetFor(chainId, withTimeout(signal, 15_000));
      return { ...target, expiresAt };
    },
    staleTime: ({ state }) => Math.max(0, (state.data?.expiresAt ?? 0) - state.dataUpdatedAt),
    gcTime: Infinity,
    networkMode: "always",
    retry: false,
  });
}

export async function recordPaymentTarget(client: QueryClient, chainId: number): Promise<RecordedDepositTarget> {
  const options = depositTargetOptions(chainId);
  const previous = client.getQueryData(options.queryKey);
  const target = await client.fetchQuery({ ...options, staleTime: 0 });
  if (previous && (target.rollup !== previous.rollup || target.token !== previous.token || target.decimals !== previous.decimals)) {
    throw new Error(`Deposit settings changed. The new contract is ${target.rollup} and the USDC token is ${target.token}. Review these addresses before retrying.`);
  }
  return target;
}

export function registrationTarget(client: QueryClient, chainId: number): Promise<DepositTarget> {
  return client.fetchQuery({
    queryKey: ["perps-registration-target", chainId],
    queryFn: ({ signal }) => targetFor(chainId, signal),
    staleTime: 0,
    retry: false,
  });
}

export async function targetFor(chainId: number, signal: AbortSignal): Promise<DepositTarget> {
  const value = await readPerpsLookup(`/api/perps-deposit-target?chainId=${chainId}`, "Perps deposit configuration is unavailable for this network.", signal);
  if (!value || typeof value !== "object" || !("chainId" in value) || value.chainId !== chainId || !("rollup" in value) || typeof value.rollup !== "string" || !isAddress(value.rollup) || !("token" in value) || typeof value.token !== "string" || !isAddress(value.token) || !("decimals" in value) || typeof value.decimals !== "number" || !Number.isInteger(value.decimals) || value.decimals < 0 || value.decimals > 18) throw new Error("Invalid Perps deposit configuration.");
  return { chainId, rollup: getAddress(value.rollup), token: getAddress(value.token), decimals: value.decimals };
}
