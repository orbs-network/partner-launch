import { useEffect } from "react";
import { useAccount } from "wagmi";
import { onboardingStepOrder, REVENUE_STEP } from "../onboarding-steps";
import { useOnboardingStore } from "../store";

/** Keep the unfinished Perps setup tied to the account from Earnings onward. */
export function useRevenueWallet(step: number, busy: boolean) {
  const { address, status } = useAccount();
  useEffect(() => {
    const draft = useOnboardingStore.getState();
    if (busy || draft.completed || draft.step !== step ||
      onboardingStepOrder.indexOf(step) < onboardingStepOrder.indexOf(REVENUE_STEP)) return;
    if (status === "connected" && address && draft.revenueWallet.toLowerCase() !== address.toLowerCase()) {
      draft.setRevenueWallet(address);
    } else if (status === "disconnected" && step === REVENUE_STEP && draft.revenueWallet) {
      draft.setRevenueWallet("");
    }
  }, [address, status, step, busy]);
}
