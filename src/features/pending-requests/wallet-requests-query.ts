import { portalFetch } from "../../lib/telemetry/portal-fetch.js";
import { mockMode } from "@/features/onboarding/mock/mode";
import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { withTimeout } from "../../lib/abort-signal.js";
import type { Address } from "viem";
import { formatBuilderFeePercent } from "../onboarding/builder-fee";
import { readRequest, type PendingRequest } from "./request-record";

export function readWalletRequest(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  return readRequest({ ...item, notification: item.deliveryPending || item.notificationSkipped === true ? undefined : "telegram", ...(typeof item.builderFeeTenthsBps === "number" ? { extraFeePercent: formatBuilderFeePercent(item.builderFeeTenthsBps) } : {}) });
}

export function walletRequestsOptions(address: Address) {
  return queryOptions({
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    retryOnMount: false,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    queryKey: ["wallet-requests", address.toLowerCase()] as const,
    queryFn: async () => {
      if (mockMode) return { requests: [], perpsIds: [] };
      // Not tied to unmount (the result is shared), but bounded so a stalled database cannot leave a permanent skeleton.
      const response = await portalFetch(`/api/wallet-requests?${new URLSearchParams({ wallet: address })}`, { signal: withTimeout(undefined, 20_000), cache: "no-store" });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body && typeof body === "object" && "error" in body && typeof body.error === "string" ? body.error : "Your setups are temporarily unavailable.");
      if (!body || typeof body !== "object" || !("requests" in body) || !Array.isArray(body.requests)) throw new Error("We couldn’t load your setups.");
      const requests = body.requests.map(readWalletRequest).filter((value: PendingRequest | null): value is PendingRequest => !!value);
      if (body.requests.length && !requests.length) throw new Error("We couldn’t load your setups.");
      return { requests, perpsIds: requests.filter(request => request.kind === "perps" && !request.reviewOnly).map(request => request.id) };
    },
  });
}

export async function refreshAfterWorkspaceCreation(client: QueryClient, address: Address) {
  const options = { ...walletRequestsOptions(address), staleTime: 0 };
  // An initial lookup started before the workspace committed can still return an empty list.
  if (client.isFetching({ queryKey: options.queryKey, exact: true })) await client.prefetchQuery(options);
  await client.prefetchQuery(options);
}
