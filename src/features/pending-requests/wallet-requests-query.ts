import { withTimeout } from "../../lib/abort-signal.js";
import { queryOptions } from "@tanstack/react-query";
import type { Address } from "viem";
import { formatBuilderFeePercent } from "../onboarding/builder-fee";
import { readRequest, type PendingRequest } from "./request-record";

export function walletRequestsOptions(address: Address) {
  return queryOptions({
    staleTime: 120_000,
    refetchInterval: 120_000,
    queryKey: ["wallet-requests", address.toLowerCase()] as const,
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/wallet-requests", { signal: withTimeout(signal), method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address }) });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body && typeof body === "object" && "error" in body && typeof body.error === "string" ? body.error : "Your workspaces are temporarily unavailable.");
      if (!body || typeof body !== "object" || !("requests" in body) || !Array.isArray(body.requests)) throw new Error("Your workspaces could not be read.");
      const requests = body.requests.map((value: unknown) => {
        if (!value || typeof value !== "object") return null;
        const item = value as Record<string, unknown>;
        return readRequest({ ...item, notification: "telegram", ...(typeof item.builderFeeTenthsBps === "number" ? { extraFeePercent: formatBuilderFeePercent(item.builderFeeTenthsBps) } : {}) });
      }).filter((value: PendingRequest | null): value is PendingRequest => !!value);
      if (body.requests.length && !requests.length) throw new Error("Your workspaces could not be read.");
      return { requests, perpsIds: requests.filter(request => request.kind === "perps").map(request => request.id) };
    },
  });
}
