import { mockMode } from "@/features/onboarding/mock/mode";
import { queryOptions, useIsMutating, useQuery } from "@tanstack/react-query";
import { useAccount } from "wagmi";
import { zeroAddress, type Address } from "viem";

import { readDepositStatus } from "../perps-deposit-status";

export function perpsDepositStatusOptions(chainId: number, address: Address) {
  return queryOptions({
    networkMode: "always",
    queryKey: ["perps-deposits", chainId, address.toLowerCase()] as const,
    staleTime: Infinity,
    queryFn: async ({ signal }): ReturnType<typeof readDepositStatus> => mockMode ? { hasDeposited: false } : readDepositStatus(chainId, address, signal),
  });
}

export function usePerpsDeposits(chainId: number | undefined, enabled: boolean) {
  const { address, isConnected } = useAccount();
  const depositing = useIsMutating({ mutationKey: ["perps-deposit", chainId, address?.toLowerCase()] }) > 0;
  const options = perpsDepositStatusOptions(chainId ?? 0, address ?? zeroAddress);
  return useQuery({ ...options, enabled: enabled && !!chainId && !!address && isConnected && !depositing,
    retry: false,
  });
}
