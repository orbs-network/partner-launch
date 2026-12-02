import { useRef } from "react";
import { ArrowLeft, LoaderCircle } from "lucide-react";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useAccount } from "wagmi";
import { Button } from "@/components/ui/button";
import { DepositSummary } from "../components/DepositSummary";
import { DepositProgressDialog } from "../components/DepositProgressDialog";
import { useSetupSubmission } from "../hooks/useSetupSubmission";
import { useOnboardingStore } from "../store";

export function DepositStep({ disabled, onBack, onBusyChange, onComplete }: {
  disabled: boolean;
  onBack?: () => void;
  onBusyChange: (busy: boolean) => void;
  onComplete: () => void;
}) {
  const actionRef = useRef<HTMLButtonElement>(null);
  const chainIds = useOnboardingStore((state) => state.chainIds);
  const chainId = chainIds.length === 1 ? chainIds[0] : null;
  const submission = useSetupSubmission({ onBusyChange, onComplete });
  const { isConnected, address } = useAccount();
  const { openConnectModal } = useConnectModal();
  const needsWallet = !isConnected || !address;
  const controlsDisabled = disabled || submission.busy;

  return (
    <>
      <DepositSummary chainId={chainId} />
      <DepositProgressDialog progress={submission.depositProgress} open={submission.progressOpen} onClose={submission.closeProgress} returnFocusRef={actionRef} chainId={chainId} />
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
          onClick={submission.depositProgress ? submission.reopenProgress : needsWallet ? openConnectModal : () => submission.save()}
          disabled={!submission.depositProgress && (controlsDisabled || (needsWallet && !openConnectModal))}
          aria-busy={submission.busy}
        >
          {submission.depositProgress && !submission.progressOpen ? "View deposit progress" : submission.busy ? submission.phase === "sending" ? "Submitting setup…" : submission.phase === "connecting" ? "Connecting wallet…" : submission.phase : needsWallet ? "Connect wallet to deposit" : "Deposit and submit"}
          {submission.busy ? <LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
        </Button>
      </div>
      <span role="status" className="sr-only">{submission.busy ? submission.phase === "sending" ? "Submitting your setup." : submission.phase : ""}</span>
    </>
  );
}
