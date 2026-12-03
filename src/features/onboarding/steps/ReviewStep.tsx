import { useRef } from "react";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useAccount, useConfig } from "wagmi";
import { getAccount } from "wagmi/actions";
import { ReviewSummary } from "../ReviewSummary";
import { DepositProgressDialog } from "../components/DepositProgressDialog";
import { ReviewAffiliateRow } from "../components/ReviewAffiliateRow";
import { useReviewAffiliate } from "../hooks/useReviewAffiliate";
import { useSetupSubmission } from "../hooks/useSetupSubmission";
import { useOnboardingStore } from "../store";
import { TermsStep } from "./TermsStep";

export function ReviewStep({ checkingFunding, error, onBusyChange, onSubmittingChange, disabled, onBack, onComplete }: {
  checkingFunding: boolean;
  onSubmittingChange: (busy: boolean) => void;
  error?: string; onBusyChange: (busy: boolean) => void; disabled: boolean;
  onBack?: () => void; onComplete: () => void;
}) {
  const action = useRef<HTMLButtonElement>(null);
  const wallet = useAccount();
  const config = useConfig();
  const { openConnectModal } = useConnectModal();
  const { chainIds, partnerName } = useOnboardingStore();
  const submission = useSetupSubmission({ onSubmittingChange, onComplete });
  const locked = disabled || submission.busy;
  const affiliate = useReviewAffiliate(locked);
  const loading = affiliate.loading || checkingFunding || submission.busy;
  const issue = submission.affiliateError?.id === partnerName ? submission.affiliateError.message : undefined;
  function submit() {
    if (locked || loading) return;
    if (!wallet.isConnected) { openConnectModal?.(); return; }
    const live = getAccount(config);
    if (!affiliate.ready || live.status !== "connected" || live.address !== wallet.address || live.connector?.uid !== wallet.connector?.uid) return;
    submission.save(affiliate.walletHasId);
  }
  return <>
    <ReviewSummary onBusyChange={onBusyChange} disabled={locked}
      affiliateRow={<ReviewAffiliateRow affiliate={affiliate} disabled={locked} onBusyChange={onBusyChange} />} />
    <TermsStep error={error} disabled={locked} actionLoading={loading} actionRef={action}
      actionDisabled={wallet.isConnected ? !affiliate.ready : !openConnectModal}
      actionLabel={wallet.isConnected ? "Submit" : "Connect wallet to submit"} onBack={onBack} onFinish={submit}>
      {issue && <p role="alert" className="mt-3 text-sm text-(--danger)">{issue}</p>}
    </TermsStep>
    <DepositProgressDialog progress={submission.depositProgress} open={submission.progressOpen} onClose={submission.closeProgress} returnFocusRef={action} chainId={chainIds.length === 1 ? chainIds[0] : null} />
  </>;
}
