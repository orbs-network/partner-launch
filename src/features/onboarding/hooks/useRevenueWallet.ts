import { useOnboardingStore } from "../store";
import { useWalletAddress } from "./useWalletAddress";

export function useRevenueWallet(onBusyChange?: (busy: boolean) => void,
  field?: { value: string; onChange: (value: string) => void },
) {
  return useWalletAddress({
    getTarget: () => {
      const draft = useOnboardingStore.getState();
      return { scope: JSON.stringify([draft.revision, draft.step, draft.partnerName]), value: field?.value ?? draft.revenueWallet };
    },
    onAddress: field?.onChange ?? (address => useOnboardingStore.getState().setRevenueWallet(address)),
    onBusyChange,
  });
}
