import { useRef } from "react";
import { ArrowLeft, CircleCheck, LoaderCircle } from "lucide-react";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useAccount } from "wagmi";
import type { DepositCheck } from "../hooks/usePerpsFundingRequirement";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { useWalletRequests } from "@/features/pending-requests/wallet-requests-context";
import { DepositSummary } from "../components/DepositSummary";
import { SetupSummary } from "../components/SetupSummary";
import { DexIdSigningSummary } from "../components/DexIdSigningSummary";
import { DepositProgressDialog } from "../components/DepositProgressDialog";
import { usePerpsDepositStep } from "../hooks/usePerpsDepositStep";
import { useSetupSubmission } from "../hooks/useSetupSubmission";
import { useOnboardingStore } from "../store";

export function DepositStep({ disabled, check, needsDexId, onBack, onBusyChange, onSubmittingChange, onComplete }: {
  check: DepositCheck;
  needsDexId: boolean;
  onSubmittingChange: (busy: boolean) => void;
  onComplete: () => void;
  disabled: boolean;
  onBack?: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const actionRef = useRef<HTMLButtonElement>(null);
  const depositRef = useRef<HTMLButtonElement>(null);
  const draft = useOnboardingStore();
  const { chainIds } = draft;
  const chainId = chainIds.length === 1 ? chainIds[0] : null;
  const deposit = usePerpsDepositStep(onBusyChange);
  const setup = useSetupSubmission({ onSubmittingChange, onComplete });
  const { isConnected, address, isConnecting, isReconnecting } = useAccount();
  const { loading: checkingWorkspaces, canCreateWorkspace } = useWalletRequests();

  const { openConnectModal } = useConnectModal();
  const needsWallet = !isConnected || !address;
  const restoringWallet = isConnecting || isReconnecting;
  const loadingData = restoringWallet || checkingWorkspaces || (!needsWallet && check.checking);
  const controlsDisabled = disabled || deposit.busy || setup.busy;
  const { canReopen } = deposit.progress;
  const issue = setup.affiliateError?.message;
  function handleDeposit() {
    if (canReopen) { deposit.progress.reopen(); return; }
    if (controlsDisabled || loadingData) return;
    if (needsWallet) { openConnectModal?.(); return; }
    if (!check.met) void deposit.deposit();
  }
  const depositLabel = canReopen ? "View deposit progress" : needsWallet ? "Connect wallet" :
    check.canRecover ? "Recover deposit" : "Deposit";

  const showDepositStatus = !needsWallet && !loadingData && !deposit.busy && !check.canRecover;
  const depositMessage = check.hasDeposited ? "Your deposit has been confirmed" :
    check.requiresDeposit ? "Complete your deposit to continue" : undefined;

  const confirming = deposit.busy && deposit.progress.progress?.step === "deposit-confirm";
  if (confirming || (loadingData && !deposit.busy && !setup.busy)) {
    return <div role="status" aria-busy="true" aria-label={confirming ? "Confirming your deposit" : "Checking deposit requirement"} className="grid gap-4">
      <Skeleton className="h-32 w-full rounded-[20px]" />
      <Skeleton className="h-24 w-full rounded-[20px]" />
      <Skeleton className="h-12 w-full rounded-2xl" />
    </div>;
  }
  return (
    <>
      <div className="grid gap-4">
        <DepositSummary chainId={chainId}>
          {check.met ? (
            <p role="status" className="ml-auto flex items-center gap-1.5 rounded-full bg-(--friendly-mint-bg) px-3 py-1.5 text-[13px] font-medium text-(--friendly-mint)">
              <CircleCheck size={20} className="shrink-0" aria-hidden="true" />
              Deposited
            </p>
          ) : (
            <Button ref={depositRef} type="button" className="ml-auto" onClick={handleDeposit}
              disabled={!canReopen && (controlsDisabled || loadingData || (needsWallet && !openConnectModal))}>
              {depositLabel}
            </Button>
          )}
        </DepositSummary>
        {needsDexId && address && chainId !== null
          ? <DexIdSigningSummary address={address} chainId={chainId} />
          : <SetupSummary draft={draft} label="Workspace details to submit" showNetwork={false} />}
      </div>
      <DepositProgressDialog progress={setup.depositProgress ?? deposit.progress.progress} open={setup.progressOpen || deposit.progress.open} onClose={setup.depositProgress ? setup.closeProgress : deposit.progress.close} returnFocusRef={check.met ? actionRef : depositRef} chainId={chainId} />
      {issue && <p role="alert" className="mt-3 text-sm text-(--danger)">{issue} Go back to Review to check your Dex ID.</p>}
      <div className="mt-5 flex items-start gap-3 max-[720px]:gap-2.5">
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
        {canCreateWorkspace && <Button
          ref={actionRef}
          type="button"
          className="min-w-0 flex-1 whitespace-normal max-[720px]:px-3 max-[720px]:text-[13px]"
          onClick={() => setup.save(useOnboardingStore.getState().affiliateSource === "wallet")}
          disabled={!check.met || controlsDisabled || loadingData || needsWallet}
          aria-describedby={showDepositStatus && depositMessage ? "workspace-deposit-status" : undefined}
          aria-busy={setup.busy}
        >
          Create workspace
          {setup.busy ? <LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
        </Button>}
      </div>
      {showDepositStatus && depositMessage && (
        <p id="workspace-deposit-status" className="pt-4 text-center text-[13px] leading-normal text-(--muted)">{depositMessage}</p>
      )}
      <span role="status" className="sr-only">{setup.phase || (deposit.busy ? deposit.phase || "Checking deposit." : loadingData ? "Loading deposit details." : "")}</span>
    </>
  );
}
