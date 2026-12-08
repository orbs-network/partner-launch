import { useContext, useEffect } from "react";
import { useAccount } from "wagmi";
import { SetupVisibilityContext } from "../setup-visibility-context";
import { useOnboardingStore } from "../store";
import { TERMS_STEP, WELCOME_STEP } from "../onboarding-steps";
import { hasNonSubpartnerReferral } from "../affiliate-id";
import { useExistingAffiliate } from "./useExistingAffiliate";
import { confirmedPerpsChainId } from "../state/draft";

export function useReviewAffiliate(paused: boolean) {
  const { isConnected } = useAccount();
  const { step, completed, partnerName, affiliateSource, setPartnerName } = useOnboardingStore();
  const chain = useOnboardingStore(confirmedPerpsChainId);
  const visible = useContext(SetupVisibilityContext);
  const existing = useExistingAffiliate(visible && step !== WELCOME_STEP && !completed);
  const owned = existing.data;
  useEffect(() => {
    if (!visible || paused || completed || step === WELCOME_STEP || !chain || !isConnected || !existing.isSuccess) return;
    if (owned && !hasNonSubpartnerReferral(owned) && (owned !== partnerName || affiliateSource !== "wallet")) setPartnerName(owned, "wallet", "lookup");
  }, [visible, paused, completed, step, chain, isConnected, existing.isSuccess, owned, partnerName, affiliateSource, setPartnerName]);
  const networkMissing = isConnected && step === TERMS_STEP && !chain;
  return {
    conflictingCode: hasNonSubpartnerReferral(owned) ? owned : undefined,
    checkingReferral: existing.isPending,
    referralUnavailable: existing.isError,
    ready: step === TERMS_STEP && !!chain && isConnected && existing.isSuccess && !hasNonSubpartnerReferral(owned) && (!owned || owned === partnerName),
    loading: isConnected && existing.isFetching,
    failed: isConnected && (networkMissing || existing.isError), networkMissing,
    needsDexId: isConnected && existing.isSuccess && !owned,
    retry: () => void existing.refetch(),
  };
}
