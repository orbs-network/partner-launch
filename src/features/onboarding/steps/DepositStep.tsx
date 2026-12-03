import { useRef } from "react";
import { ArrowLeft, LoaderCircle } from "lucide-react";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useAccount } from "wagmi";
import type { DepositCheck } from "../hooks/usePerpsFundingRequirement";
import { Button } from "@/components/ui/button";
import { useWalletRequests } from "@/features/pending-requests/wallet-requests-context";
import { DepositSummary } from "../components/DepositSummary";
import { DepositProgressDialog } from "../components/DepositProgressDialog";
import { usePerpsDepositStep } from "../hooks/usePerpsDepositStep";
import { TERMS_STEP } from "../onboarding-steps";
import { useOnboardingStore } from "../store";

export function DepositStep({ disabled, check, onBack, onBusyChange }: {
  check: DepositCheck;
  disabled: boolean;
  onBack?: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const actionRef = useRef<HTMLButtonElement>(null);
  const chainIds = useOnboardingStore((state) => state.chainIds);
  const chainId = chainIds.length === 1 ? chainIds[0] : null;
  const submission = usePerpsDepositStep(onBusyChange, () => useOnboardingStore.getState().setStep(TERMS_STEP));
  const { isConnected, address, isConnecting, isReconnecting } = useAccount();
  const { loading: checkingWorkspaces } = useWalletRequests();
  const retryCheck = isConnected && check.needsRetry;

  const { openConnectModal } = useConnectModal();
  const needsWallet = !isConnected || !address;
  const restoringWallet = isConnecting || isReconnecting;
  const loadingData = restoringWallet || checkingWorkspaces || (!needsWallet && check.fetching);
  const buttonBusy = submission.busy ? submission.progress.progress?.step === "deposit-confirm" : loadingData;
  const controlsDisabled = disabled || submission.busy;
  const { canReopen } = submission.progress;

  return (
    <>
      <DepositSummary chainId={chainId} />
      <DepositProgressDialog progress={submission.progress.progress} open={submission.progress.open} onClose={submission.progress.close} returnFocusRef={actionRef} chainId={chainId} />
      {retryCheck ? <p role="status" className="mt-4 text-sm text-(--muted)">Couldn’t check your Perps deposit history. Retry the check to continue.</p> : null}
      <div className="mt-5 flex items-center gap-3 max-[720px]:gap-2.5">
        {onBack ? (
          <Button
            variant="ghost"
            className="min-w-[85px] bg-transparent text-[13px] text-(--muted) hover:enabled:bg-(--control-hover) hover:enabled:text-(--link) disabled:text-(--disabled-text) max-[720px]:min-w-[77px] max-[720px]:text-[12px]"
            type="button"
            onClick={onBack}
            disabled={controlsDisabled}
          >
            <ArrowLeft size={18} aria-hidden="true" />
            Back
          </Button>
        ) : null}
        <Button
          ref={actionRef}
          type="button"
          className="min-w-0 flex-1 whitespace-normal max-[720px]:px-3 max-[720px]:text-[13px]"
          onClick={canReopen ? submission.progress.reopen : needsWallet ? openConnectModal : retryCheck ? check.retry : submission.deposit}
          disabled={!canReopen && (controlsDisabled || loadingData || (needsWallet && !openConnectModal))}
          aria-busy={buttonBusy}
        >
          {canReopen ? "View deposit progress" : needsWallet && !restoringWallet ? "Connect wallet to deposit" : retryCheck ? "Retry deposit check" : check.canRecover ? "Recover deposit" : "Deposit"}
          {buttonBusy ? <LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
        </Button>
      </div>
      <span role="status" className="sr-only">{submission.busy ? submission.phase || "Checking deposit." : loadingData ? "Loading deposit details." : ""}</span>
    </>
  );
}
