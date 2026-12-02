import { useRef } from "react";
import { ArrowLeft, LoaderCircle } from "lucide-react";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useAccount } from "wagmi";
import { Button } from "@/components/ui/button";
import { DepositSummary } from "../components/DepositSummary";
import { DepositProgressDialog } from "../components/DepositProgressDialog";
import { usePerpsAccountBalance } from "../hooks/usePerpsAccountBalance";
import { usePerpsDepositStep } from "../hooks/usePerpsDepositStep";
import { PARTNER_STEP } from "../onboarding-steps";
import { useOnboardingStore } from "../store";

export function DepositStep({ disabled, onBack, onBusyChange }: {
  disabled: boolean;
  onBack?: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const actionRef = useRef<HTMLButtonElement>(null);
  const chainIds = useOnboardingStore((state) => state.chainIds);
  const chainId = chainIds.length === 1 ? chainIds[0] : null;
  const submission = usePerpsDepositStep(onBusyChange, () => useOnboardingStore.getState().setStep(PARTNER_STEP));
  const { isConnected, address } = useAccount();
  const balance = usePerpsAccountBalance(chainId ?? undefined);
  const savedDeposit = useOnboardingStore(state => state.perpsDeposit);
  const { openConnectModal } = useConnectModal();
  const needsWallet = !isConnected || !address;
  const controlsDisabled = disabled || submission.busy;

  return (
    <>
      <DepositSummary chainId={chainId} />
      <DepositProgressDialog progress={submission.progress.progress} open={submission.progress.open} onClose={submission.progress.close} returnFocusRef={actionRef} chainId={chainId} />
      {isConnected && balance.data === true && !balance.isError && !(savedDeposit && savedDeposit.chainId === chainId && savedDeposit.payer.toLowerCase() === address?.toLowerCase()) ? <div className="mt-4 rounded-xl bg-(--primary-soft) p-4 text-sm text-(--secondary-text)"><p>Your Perps account already has enough funds on this network.</p><Button type="button" variant="secondary" className="mt-2 min-h-11" disabled={controlsDisabled} onClick={() => void submission.skip()}>Continue with existing balance</Button></div> : null}
      {isConnected && balance.isError ? <p role="status" className="mt-4 text-sm text-(--muted)">Couldn’t check your existing Perps balance. You can deposit or <button type="button" className="min-h-11 text-(--link) underline" disabled={controlsDisabled} onClick={() => void balance.refetch()}>retry the check</button>.</p> : null}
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
          onClick={submission.progress.progress ? submission.progress.reopen : needsWallet ? openConnectModal : () => submission.deposit()}
          disabled={!submission.progress.progress && (controlsDisabled || (needsWallet && !openConnectModal))}
          aria-busy={submission.busy}
        >
          {submission.progress.progress && !submission.progress.open ? "View deposit progress" : needsWallet ? "Connect wallet to deposit" : "Deposit"}
          {submission.busy && submission.progress.progress && !submission.progress.open ? <LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
        </Button>
      </div>
      <span role="status" className="sr-only">{submission.busy ? submission.phase || "Checking deposit." : ""}</span>
    </>
  );
}
