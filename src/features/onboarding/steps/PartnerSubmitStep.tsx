import { useRef, useState } from "react";
import { ArrowLeft, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useOnboardingStore } from "../store";
import { validateAffiliateId } from "../affiliate-id";
import { useSetupSubmission } from "../hooks/useSetupSubmission";
import { DepositProgressDialog } from "../components/DepositProgressDialog";
import { PartnerStep } from "./PartnerStep";
import { useExistingAffiliate } from "../hooks/useExistingAffiliate";
import { useAccount, useConfig } from "wagmi";
import { getAccount } from "wagmi/actions";

export function PartnerSubmitStep({ disabled, onBack, onBusyChange, onComplete }: {
  disabled: boolean; onBack?: () => void; onBusyChange: (busy: boolean) => void; onComplete: () => void;
}) {
  const draft = useOnboardingStore();
  const [attempted, setAttempted] = useState(false);
  const [selectionError, setSelectionError] = useState<{ id: string; address: string; message: string } | null>(null);
  const action = useRef<HTMLButtonElement>(null);
  const wallet = useAccount();
  const config = useConfig();
  const existing = useExistingAffiliate();
  const submission = useSetupSubmission({ onBusyChange, onComplete });
  const existingId = wallet.isConnected && !existing.isError ? existing.data : undefined;
  const checkingExisting = wallet.isConnected && existing.isPending;
  const lookupError = wallet.isConnected && existing.isError;
  const displayedId = existingId ?? draft.partnerName;
  const error = attempted ? validateAffiliateId(displayedId) ?? (selectionError?.id === displayedId && selectionError.address === wallet.address?.toLowerCase() ? selectionError.message : submission.affiliateError?.id === displayedId ? submission.affiliateError.message : "") : "";
  function submit() {
    if (submission.depositProgress) { submission.reopenProgress(); return; }
    const live = getAccount(config);
    if (disabled || submission.busy || !wallet.isConnected || !wallet.address || !live.isConnected || live.address?.toLowerCase() !== wallet.address.toLowerCase() || live.connector?.uid !== wallet.connector?.uid || existing.isFetching || existing.isError) return;
    setAttempted(true);
    setSelectionError(null);
    if (validateAffiliateId(displayedId)) { document.getElementById("partner-name")?.focus(); return; }
    if (existingId && existingId !== draft.partnerName) {
      useOnboardingStore.getState().setDexName(existingId);
      if (useOnboardingStore.getState().partnerName !== existingId) { setSelectionError({ id: existingId, address: wallet.address.toLowerCase(), message: "A deposit is still pending. Return to the deposit step to recover it." }); return; }
    }
    submission.save();
  }
  return <>
    <PartnerStep error={error} disabled={disabled || submission.busy} existingAffiliate={existingId} checkingExisting={checkingExisting} lookupError={lookupError} onRetry={() => void existing.refetch()} onEnter={submit} />
    <DepositProgressDialog progress={submission.depositProgress} open={submission.progressOpen} onClose={submission.closeProgress} returnFocusRef={action} chainId={draft.chainIds.length === 1 ? draft.chainIds[0] : null} />
    <div className="mt-5 flex items-center gap-3 max-[720px]:gap-2.5">
      {onBack ? <Button type="button" variant="ghost" disabled={disabled || submission.busy} onClick={onBack} className="min-w-[85px] text-[13px] text-(--muted)"><ArrowLeft size={18} aria-hidden="true" />Back</Button> : null}
      <Button ref={action} type="button" className="min-w-0 flex-1 whitespace-normal max-[720px]:px-3 max-[720px]:text-[13px]" onClick={submit} disabled={!submission.depositProgress && (disabled || submission.busy || !wallet.isConnected || existing.isFetching || existing.isError)} aria-busy={submission.busy}>
        {submission.depositProgress && !submission.progressOpen ? "View progress" : "Submit setup"}
        {submission.busy && !submission.progressOpen && (submission.depositProgress || submission.phase === "sending") ? <LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
      </Button>
    </div>
    <p role="status" className="sr-only">{submission.busy ? submission.phase === "sending" ? "Submitting setup." : submission.phase === "connecting" ? "Connecting wallet." : submission.phase || "Checking affiliate ID." : ""}</p>
  </>;
}
