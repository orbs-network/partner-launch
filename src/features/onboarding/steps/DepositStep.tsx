import { useQueryClient } from "@tanstack/react-query";
import { perpsDepositStatusOptions } from "../hooks/usePerpsDeposits";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useAccount } from "wagmi";
import type { DepositCheck } from "../hooks/usePerpsFundingRequirement";
import { Button } from "@/components/ui/button";
import { useWalletRequests } from "@/features/pending-requests/wallet-requests-context";
import { PERPS_DEPOSIT_AMOUNT } from "../perps-deposit-amount";
import { CreatePerpsWorkspaceDialog } from "../components/CreatePerpsWorkspaceDialog";
import { RecoverDepositDialog } from "../components/RecoverDepositDialog";
import { DepositedBadge } from "../components/DepositedBadge";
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
  const queryClient = useQueryClient();
  const actionRef = useRef<HTMLButtonElement>(null);
  const depositRef = useRef<HTMLButtonElement>(null);
  const chainIds = useOnboardingStore(state => state.chainIds);
  const chainId = chainIds.length === 1 ? chainIds[0] : null;
  const deposit = usePerpsDepositStep(onBusyChange);
  const [createOpen, setCreateOpen] = useState(false);
  const setup = useSetupSubmission({ confirmedHash: check.confirmedHash, onSubmittingChange, onComplete: () => {
    setCreateOpen(false);
    onComplete();
  } });
  const { isConnected, address, isConnecting, isReconnecting } = useAccount();
  const { loading: checkingWorkspaces, canCreateWorkspace, error: workspaceError, refreshError, refresh } = useWalletRequests();

  const { openConnectModal } = useConnectModal();
  const needsWallet = !isConnected || !address;
  const restoringWallet = isConnecting || isReconnecting;
  const loadingData = restoringWallet || checkingWorkspaces || (!needsWallet && check.checking);
  const verificationToastId = useId();
  const { verificationFailed, retrying, retry } = check;
  useEffect(() => {
    if (needsWallet || !verificationFailed || retrying) return;
    toast.error("Couldn’t verify your deposit.", {
      id: verificationToastId, duration: Infinity, action: { label: "Retry", onClick: retry },
    });
    return () => { toast.dismiss(verificationToastId); };
  }, [address, chainId, needsWallet, verificationFailed, retrying, retry, verificationToastId]);
  const controlsDisabled = disabled || deposit.busy || setup.busy;
  const { canReopen } = deposit.progress;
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
    if (verificationFailed) { retry(); return; }
    if (check.requiresDeposit) void deposit.deposit();
  }
  const depositLabel = canReopen ? "View deposit progress" : needsWallet ? "Connect wallet" :
    verificationFailed ? "Retry deposit check" : check.verificationPending ? "Verifying deposit…" : "Deposit";

  const confirming = deposit.busy && deposit.progress.progress?.step === "deposit-confirm";
  const verifying = confirming || check.verificationPending;
  const depositMessage = needsWallet || verificationFailed ? undefined :
    check.paid ? "Your deposit has been confirmed" :
    verifying ? "Waiting for your deposit to be confirmed." :
    check.invalidDeposit ? "The transaction did not complete this deposit. You can try again." :
    check.requiresDeposit ? "Complete your deposit to continue" : undefined;

  return (
    <>
      <DepositSummary chainId={chainId}>
        {check.paid ? (
          <DepositedBadge />
        ) : (check.missingHash || check.verificationPending) && address && chainId ? (
          <RecoverDepositDialog key={chainId + address} chainId={chainId} payer={address} disabled={controlsDisabled} onRecover={hash => {
            // Recovery verifies a different hash from the one still being polled.
            // Cancel that read before publishing the verified result to the shared cache.
            void queryClient.cancelQueries({ queryKey: perpsDepositStatusOptions(chainId, address).queryKey.slice(0, 3) });
            const result = { hasDeposited: true, verifiedHash: hash };
            queryClient.setQueryData(perpsDepositStatusOptions(chainId, address, hash).queryKey, result);
            queryClient.setQueryData(perpsDepositStatusOptions(chainId, address).queryKey, result);
            useOnboardingStore.getState().setPerpsDeposit({ chainId, payer: address, hash });
          }} />
        ) : (
          <Button ref={depositRef} type="button" className="ml-auto" onClick={handleDeposit}
            disabled={!canReopen && (controlsDisabled || loadingData || (needsWallet ? !openConnectModal : !check.requiresDeposit && (!verificationFailed || retrying)))}>
            {depositLabel}
          </Button>
        )}
      </DepositSummary>
      {depositMessage && (
        <p role="status" id="workspace-deposit-status" className="mt-2 text-[13px] leading-normal text-(--muted)">{depositMessage}</p>
      )}
      <DepositProgressDialog transferDescription={`Confirm the ${PERPS_DEPOSIT_AMOUNT} USDC transfer in your wallet.`} progress={deposit.progress.progress} open={deposit.progress.open} onClose={deposit.progress.close} returnFocusRef={check.paid ? actionRef : depositRef} chainId={chainId} />
      <section aria-labelledby="workspace-submit-title" className="mt-4 grid gap-3 rounded-[22px] border border-(--panel-border) bg-(--control-bg) p-5 max-[720px]:p-4">
        <h2 id="workspace-submit-title" className="text-base font-semibold">Submit workspace</h2>
        <p id="workspace-submit-instructions" className="text-sm leading-relaxed text-(--muted)">After your deposit is confirmed, sign your Dex ID registration in your wallet to submit the workspace for review.</p>
        {(refreshError || workspaceError) && !setup.phase && <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
          Couldn’t check your workspaces.
          <Button type="button" variant="secondary" disabled={controlsDisabled} onClick={refresh}>Retry workspace check</Button>
        </div>}
        {(canCreateWorkspace("perps") || setup.phase) && (
          <Button ref={actionRef} type="button" onClick={handleCreateWorkspace} disabled={!setup.phase && createDisabled}
            className="min-w-0 flex-1 whitespace-normal max-[720px]:px-3 max-[720px]:text-[13px]"
            aria-haspopup="dialog" aria-describedby={depositMessage ? "workspace-submit-instructions workspace-deposit-status" : "workspace-submit-instructions"}>
            {setup.phase ? "View workspace progress" : "Create workspace"}
          </Button>
        )}
      </section>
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
