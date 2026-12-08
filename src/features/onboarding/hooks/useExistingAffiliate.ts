import { useQuery } from "@tanstack/react-query";
import { useAccount } from "wagmi";
import { existingAffiliateOptions } from "../existing-affiliate-query";

export function useExistingAffiliate(enabled = true) {
  const { address, isConnected } = useAccount();
  return useQuery({ ...existingAffiliateOptions(address), enabled: enabled && !!address && isConnected });
}
