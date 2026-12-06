import { useQuery } from "@tanstack/react-query";
import { useAccount } from "wagmi";
import { useOnboardingStore } from "../store";
import { existingAffiliateOptions } from "../existing-affiliate-query";

export function useExistingAffiliate(enabled = true) {
  const { address, isConnected } = useAccount();
  const chainId = useOnboardingStore(state => state.chainIds.length === 1 ? state.chainIds[0] : undefined);
  return useQuery({ ...existingAffiliateOptions(address, chainId), enabled: enabled && !!address && isConnected && !!chainId });
}
