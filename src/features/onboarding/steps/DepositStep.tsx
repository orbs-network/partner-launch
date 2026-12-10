import { useRef, useState } from "react";
import { ArrowLeft, LoaderCircle } from "lucide-react";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useAccount } from "wagmi";
import type { DepositCheck } from "../hooks/usePerpsFundingRequirement";
import { Button } from "@/components/ui/button";
import { useWalletRequests } from "@/features/pending-requests/wallet-requests-context";
import { PERPS_DEPOSIT_AMOUNT } from "../perps-deposit-amount";
import { CreatePerpsWorkspaceDialog } from "../components/CreatePerpsWorkspaceDialog";
import { DepositedBadge } from "../components/DepositedBadge";
import { WorkspaceActionCard } from "../components/WorkspaceActionCard";
import { DepositSummary } from "../components/DepositSummary";
import { DepositProgressDialog } from "../components/DepositProgressDialog";
import { usePerpsDepositStep } from "../hooks/usePerpsDepositStep";
import { useSetupSubmission } from "../hooks/useSetupSubmission";
import { useOnboardingStore } from "../store";

export function DepositStep({ disabled, check, onBack, onBusyChange, onSubmittingChange, onComplete }: {
  check: DepositCheck;
  onSubmittingChange: (busy: boolean) => void;
  onComplete: () => void;
  disabled: boolean;
  onBack?: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const actionRef = useRef<HTMLButtonElement>(null);
  const depositRef = useRef<HTMLButtonElement>(null);
  const chainIds = useOnboardingStore(state => state.chainIds);
  const chainId = chainIds.length === 1 ? chainIds[0] : null;
  const deposit = usePerpsDepositStep(onBusyChange);
  const [createOpen, setCreateOpen] = useState(false);
  const setup = useSetupSubmission({ manualCreditId: check.manualCreditId, confirmedHash: check.confirmedHash, onSubmittingChange, onComplete: () => {
    setCreateOpen(false);
    onComplete();
  } });
  const { isConnected, address, isConnecting, isReconnecting } = useAccount();
  const { loading: checkingWorkspaces, canCreateWorkspace, error: workspaceError, refreshError, refresh } = useWalletRequests();

  const { openConnectModal } = useConnectModal();
  const needsWallet = !isConnected || !address;
  const restoringWallet = isConnecting || isReconnecting;
  const loadingData = restoringWallet || checkingWorkspaces || (!needsWallet && check.checking);
  const controlsDisabled = disabled || deposit.busy || setup.busy;
  const { canReopen } = deposit.progress;
  const submitting = setup.submitting || !!setup.phase;
  const createDisabled = !check.paid || controlsDisabled || loadingData || needsWallet;
  function handleCreateWorkspace() {
    if (setup.phase) { setCreateOpen(true); return; }
    if (createDisabled) return;
    setCreateOpen(true);
    setup.save();
  }
  function handleDeposit() {
    if (canReopen) { deposit.progress.reopen(); return; }
    if (controlsDisabled || loadingData) return;
    if (needsWallet) { openConnectModal?.(); return; }
    if (check.canDeposit) void deposit.deposit();
  }
  const depositLabel = canReopen ? "View deposit progress" : needsWallet ? "Connect wallet" : "Deposit";

  const confirming = deposit.busy && deposit.progress.progress?.step === "deposit-confirm";
  const depositMessage = needsWallet || check.paid ? undefined :
    confirming ? "Waiting for your deposit to be confirmed." :
    check.invalidDeposit ? "The transaction did not complete this deposit. You can try again." : undefined;

  return (
    <>
      <DepositSummary chainId={chainId}>
        {check.paid ? (
          <DepositedBadge label={check.manualCreditId ? "Deposit covered by credit" : undefined} />
        ) : (
          <Button ref={depositRef} type="button" className="w-full rounded-xl" onClick={handleDeposit} aria-busy={deposit.busy}
            disabled={!canReopen && (controlsDisabled || loadingData || (needsWallet ? !openConnectModal : !check.canDeposit))}>
            {depositLabel}
            {deposit.busy && <LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          </Button>
        )}
      </DepositSummary>
      {depositMessage && (
        <p role="status" id="workspace-deposit-status" className="mt-2 text-[13px] leading-normal text-(--muted)">{depositMessage}</p>
      )}
      <DepositProgressDialog transferDescription={`Confirm the ${PERPS_DEPOSIT_AMOUNT} USDC transfer in your wallet.`} progress={deposit.progress.progress} open={deposit.progress.open} onClose={deposit.progress.close} returnFocusRef={check.paid ? actionRef : depositRef} chainId={chainId} />
      <div className="mt-4">
        <WorkspaceActionCard title="2. Submit setup">
          <p id="workspace-submit-instructions" className="text-sm leading-relaxed text-(--muted)">Sign your Dex ID registration in your wallet to submit your setup.</p>
          {(refreshError || workspaceError) && !setup.phase && <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
            Couldn’t check your setups.
            <Button type="button" variant="secondary" disabled={controlsDisabled} onClick={refresh}>Retry setup check</Button>
          </div>}
          {(canCreateWorkspace("perps") || setup.phase) && (
            <Button ref={actionRef} type="button" onClick={handleCreateWorkspace} disabled={!setup.phase && createDisabled}
              className="w-full rounded-xl whitespace-normal"
              aria-haspopup="dialog" aria-busy={submitting} aria-describedby={depositMessage ? "workspace-submit-instructions workspace-deposit-status" : "workspace-submit-instructions"}>
              {setup.phase ? "View submission progress" : "Submit setup"}
              {submitting && <LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
            </Button>
          )}
          {!check.paid && <p className="text-center text-sm text-(--secondary-text)">Available after deposit</p>}
        </WorkspaceActionCard>
      </div>
      {onBack ? (
        <Button
          variant="ghost"
          className="mt-3 min-w-[85px] bg-transparent text-[13px] text-(--muted) hover:enabled:bg-(--control-hover) hover:enabled:text-(--link) disabled:text-(--disabled-text) max-[720px]:min-w-[77px] max-[720px]:text-[12px]"
          type="button"
          onClick={onBack}
          disabled={controlsDisabled}
        >
          <ArrowLeft size={18} aria-hidden="true" />
          Back
        </Button>
      ) : null}
      <CreatePerpsWorkspaceDialog phase={setup.phase} open={createOpen} onClose={() => {
        setCreateOpen(false);
        setup.showProgressToast();
      }} returnFocusRef={actionRef} />
      <span role="status" className="sr-only">{setup.phase?.stage || (deposit.busy ? deposit.phase || "Checking deposit." : loadingData ? "Loading deposit details." : "")}</span>
    </>
  );
}
