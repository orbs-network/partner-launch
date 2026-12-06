import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useAccount, useConfig } from "wagmi";
import { getAccount } from "wagmi/actions";
import { ReviewSummary } from "../ReviewSummary";
import type { useReviewAffiliate } from "../hooks/useReviewAffiliate";
import type { DepositCheck } from "../hooks/usePerpsFundingRequirement";
import { useOnboardingStore } from "../store";
import { FUNDING_STEP } from "../onboarding-steps";
import { TermsStep } from "./TermsStep";

export function ReviewStep({ affiliate, depositCheck, error, disabled, onBack }: {
  affiliate: ReturnType<typeof useReviewAffiliate>;
  depositCheck: DepositCheck;
  error?: string; disabled: boolean; onBack?: () => void;
}) {
  const wallet = useAccount();
  const config = useConfig();
  const { openConnectModal } = useConnectModal();
  function next() {
    if (disabled || affiliate.loading || depositCheck.balanceFetching) return;
    if (!wallet.isConnected) { openConnectModal?.(); return; }
    if (affiliate.failed) { if (!affiliate.networkMissing) affiliate.retry(); return; }
    const live = getAccount(config);
    if (affiliate.ready && live.status === "connected" && live.address === wallet.address && live.connector?.uid === wallet.connector?.uid)
      useOnboardingStore.getState().setStep(FUNDING_STEP);
  }
  return <>
    <ReviewSummary disabled={disabled} />
    <TermsStep error={error} disabled={disabled} actionLoading={affiliate.loading || depositCheck.balanceFetching}
      actionLabel={affiliate.failed && !affiliate.networkMissing ? "Try again" : "Next"}
      actionDisabled={wallet.isConnected ? affiliate.networkMissing || (!affiliate.ready && !affiliate.failed) : !openConnectModal}
      onBack={onBack} onFinish={next}>
      <span role="status" className="sr-only">{depositCheck.balanceFetching ? "Checking your account balance." : ""}</span>
    </TermsStep>
  </>;
}
