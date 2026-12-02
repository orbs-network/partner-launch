import { queryOptions } from "@tanstack/react-query";
import type { Address } from "viem";
import { formatBuilderFeePercent } from "../onboarding/builder-fee";
import { readRequest, type PendingRequest } from "./request-record";

export function walletRequestsOptions(address: Address) {
  return queryOptions({
    queryKey: ["wallet-requests", address.toLowerCase()] as const,
    queryFn: async () => {
      const response = await fetch("/api/wallet-requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address }) });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body && typeof body === "object" && "error" in body && typeof body.error === "string" ? body.error : "Your workspaces are temporarily unavailable.");
      if (!body || typeof body !== "object" || !("requests" in body) || !Array.isArray(body.requests)) throw new Error("Your workspaces could not be read.");
      const perpsIds = body.requests.flatMap((value: unknown) => value && typeof value === "object" && "kind" in value && value.kind === "perps" ? ["id" in value && typeof value.id === "string" ? value.id : ""] : []);
      const requests = body.requests.map((value: unknown) => {
        if (!value || typeof value !== "object") return null;
        const item = value as Record<string, unknown>;
        return readRequest({ ...item, notification: "telegram", ...(typeof item.builderFeeTenthsBps === "number" ? { extraFeePercent: formatBuilderFeePercent(item.builderFeeTenthsBps) } : {}) });
      }).filter((value: PendingRequest | null): value is PendingRequest => !!value);
      return { requests, perpsIds };
    },
  });
}
