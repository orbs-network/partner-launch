import { useQuery } from "@tanstack/react-query";
import { activationOptions } from "../onboarding/activation-query";
import type { PerpsRequest } from "./request-record";

export function useRegistryStatus(request: PerpsRequest | undefined) {
  const eligible = request?.notification === "telegram";
  const query = useQuery(activationOptions(eligible ? { ...request, owner: request.ownerWallets?.[0] } : {}));
  return { ...query, ready: eligible && query.data === "active", eligible };
}
