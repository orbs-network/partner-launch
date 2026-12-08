import { LoaderCircle } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useMountedRef } from "@/hooks/useMountedRef";
import { fundingError } from "../funding";
import { isHash, type Hash } from "viem";
import { arbitrum } from "viem/chains";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { safeStorage } from "../state/storage";
import { DepositedBadge } from "../components/DepositedBadge";
import { SpotDepositSummary } from "./SpotDepositSummary";
import { isSpotPaymentTimeout, isTemporarySpotPaymentError, SpotPaymentError } from "./spot-payment-client";
import { spotDepositLoadingMessage, type useSpotDeploymentFee } from "./useSpotDeploymentFee";

function depositErrorMessage(error: unknown) {
  if (isSpotPaymentTimeout(error)) {
    return "The deposit request timed out. Check your wallet activity before trying again.";
  }
  return fundingError(error);
}

function explorerLink(hash?: Hash) {
  if (!hash) return undefined;
  return <a href={`${arbitrum.blockExplorers.default.url}/tx/${hash}`} target="_blank" rel="noopener noreferrer"
    className="font-medium text-(--link) underline underline-offset-2">View on explorer</a>;
}

export function SpotPaymentFeedback({ fee, onDeposit, onRecoverAttempt, connect, needsWallet }: {
  fee: ReturnType<typeof useSpotDeploymentFee>; onDeposit: () => Promise<void>;
  onRecoverAttempt: (id: string) => Promise<void>;
  connect?: () => void; needsWallet: boolean;
}) {
  const [originalId, setOriginalId] = useState("");
  const [hash, setHash] = useState("");
  const [recoveryError, setRecoveryError] = useState("");
  const { payment, statusError } = fee;
  const conflict = statusError instanceof SpotPaymentError && statusError.code === "spot_app_id_taken";
  const pending = payment?.state === "pending";
  const paid = payment?.state === "paid" && !statusError;
  const retry = !!statusError && !conflict;
  const submitted = pending && !!payment.hash;
  const checkingAgain = submitted && isTemporarySpotPaymentError(statusError);
  const confirming = !needsWallet && submitted && (!statusError || checkingAgain);
  const depositBusy = fee.busy || fee.checking || confirming;
  const toastId = `spot-deposit-${useId()}`;
  const mounted = useMountedRef();
  const confirmingHash = useRef<Hash | undefined>(undefined);
  const transactionHash = payment?.hash;
  useEffect(() => {
    if (confirming && transactionHash) {
      confirmingHash.current = transactionHash;
      toast.loading(spotDepositLoadingMessage, { id: toastId, description: explorerLink(transactionHash),
        duration: Infinity, dismissible: false, closeButton: false });
      return;
    }
    const previousHash = confirmingHash.current;
    confirmingHash.current = undefined;
    const receiptHash = transactionHash ?? previousHash;
    if (statusError && !needsWallet) {
      const failedHash = statusError instanceof SpotPaymentError ? statusError.transactionHash : undefined;
      toast.error(depositErrorMessage(statusError), { id: toastId, description: explorerLink(failedHash ?? transactionHash ?? previousHash),
        duration: 6000, dismissible: true, closeButton: true });
    } else if (paid && !needsWallet && receiptHash) {
      const key = `partner-portal-spot-receipt-dismissed:${receiptHash.toLowerCase()}`;
      if (safeStorage.getItem(key) === "1") {
        toast.dismiss(toastId);
        return;
      }
      const rememberDismissal = () => { safeStorage.setItem(key, "1"); };
      toast.success("Deposit successful.", { id: toastId, description: explorerLink(receiptHash),
        duration: 5000, dismissible: true, closeButton: true, onDismiss: rememberDismissal, onAutoClose: rememberDismissal });
    } else {
      toast.dismiss(toastId);
    }
  }, [confirming, statusError, needsWallet, paid, toastId, transactionHash]);
  useEffect(() => () => { toast.dismiss(toastId); }, [toastId]);

  async function handleDeposit() {
    toast.dismiss(toastId);
    if (retry) {
      await fee.retry();
      return;
    }
    try { await onDeposit(); }
    catch (cause) {
      if (mounted.current) toast.error(depositErrorMessage(cause), { id: toastId, duration: 6000 });
    }
  }
  return <>
    <SpotDepositSummary>
      <div className="ml-auto">
        {needsWallet ? <Button type="button" onClick={connect} disabled={!connect}>Connect wallet</Button>
          : paid ? <DepositedBadge />
          : <Button type="button" onClick={handleDeposit} aria-busy={depositBusy} disabled={depositBusy || (pending && !retry && !fee.canPrompt)}>
            Deposit
            {depositBusy && <LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          </Button>}
      </div>
    </SpotDepositSummary>
    {!needsWallet && !paid && !pending && <details className="mt-3">
      <summary className="cursor-pointer text-sm text-(--link)">Recover an earlier Spot deposit</summary>
      <div className="mt-2 space-y-2">
        <Label htmlFor="spot-original-id">Original Spot Partner ID</Label>
        <Input id="spot-original-id" value={originalId} maxLength={80} onChange={event => setOriginalId(event.target.value)} />
        <Button type="button" variant="secondary" disabled={depositBusy || !originalId.trim()} onClick={async () => {
          try { await onRecoverAttempt(originalId.trim()); }
          catch (cause) { if (mounted.current) toast.error(depositErrorMessage(cause), { id: toastId }); }
        }}>Verify wallet and recover deposit</Button>
      </div>
    </details>}
    {!needsWallet && pending && !fee.canPrompt && <div className="mt-3 space-y-2">
        <p className="text-sm text-(--secondary-text)">If your wallet replaced the transaction, enter the confirmed Arbitrum hash to recover this deposit.</p>
        <Label htmlFor="spot-payment-hash">Arbitrum transaction hash</Label>
        <Input id="spot-payment-hash" name="depositTransactionHash" value={hash} onChange={event => { setHash(event.target.value.trim()); setRecoveryError(""); }} placeholder="0x…" autoComplete="off" spellCheck={false} />
        <Button type="button" variant="secondary" disabled={fee.busy || !isHash(hash)} onClick={async () => {
          if (!isHash(hash) || fee.busy) return;
          setRecoveryError("");
          try { await fee.recover(hash); }
          catch (cause) { if (mounted.current) setRecoveryError(depositErrorMessage(cause)); }
        }}>Recover deposit</Button>
        {recoveryError && <p role="alert" className="text-sm text-(--danger)">{recoveryError}</p>}
      </div>}
  </>;
}
