import { LoaderCircle } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { toast } from "sonner";
import { useMountedRef } from "@/hooks/useMountedRef";
import { fundingError } from "../funding";
import type { Hash } from "viem";
import { arbitrum } from "viem/chains";
import { Button } from "@/components/ui/button";
import { safeStorage } from "../state/storage";
import { DepositedBadge } from "../components/DepositedBadge";
import { RecoverSpotTransfer } from "./RecoverSpotTransfer";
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

export function SpotPaymentFeedback({ fee, onDeposit, connect, needsWallet, recovering, newId }: {
  fee: ReturnType<typeof useSpotDeploymentFee>; onDeposit: (recoveryOnly?: boolean) => Promise<void>; recovering: boolean; newId: boolean;
  connect?: () => void; needsWallet: boolean;
}) {
  const { payment, statusError } = fee;
  const conflict = statusError instanceof SpotPaymentError && statusError.code === "spot_app_id_taken";
  const pending = payment?.state === "pending";
  const paid = payment?.state === "paid" && !statusError;
  const retry = !!statusError && !conflict;
  const submitted = pending && !!payment.hash;
  const confirming = !needsWallet && pending && !fee.canPrompt && (submitted || !fee.busy) &&
    (!statusError || isTemporarySpotPaymentError(statusError));
  const depositBusy = recovering || fee.busy || fee.checking || confirming;
  const toastId = `spot-deposit-${useId()}`;
  const mounted = useMountedRef();
  const confirmingHash = useRef<Hash | undefined>(undefined);
  const transactionHash = payment?.hash;
  useEffect(() => {
    if (confirming) {
      confirmingHash.current = transactionHash;
      toast.loading(spotDepositLoadingMessage, { id: toastId, description: explorerLink(transactionHash),
        duration: Infinity, dismissible: false, closeButton: false });
      return;
    }
    const previousHash = confirmingHash.current;
    confirmingHash.current = undefined;
    const receiptHash = transactionHash ?? previousHash;
    if (payment?.revertedHash && !needsWallet && !statusError) {
      toast.error("The transfer failed. You can deposit again.", { id: toastId, description: explorerLink(payment.revertedHash),
        duration: 6000, dismissible: true, closeButton: true });
    } else if (statusError && !needsWallet) {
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
  }, [confirming, statusError, needsWallet, paid, toastId, transactionHash, payment?.revertedHash]);
  useEffect(() => () => { toast.dismiss(toastId); }, [toastId]);

  async function handleDeposit(recoveryOnly = false) {
    toast.dismiss(toastId);
    if (retry) {
      await fee.retry();
      return;
    }
    try { await onDeposit(recoveryOnly); }
    catch (cause) {
      if (mounted.current) toast.error(depositErrorMessage(cause), { id: toastId, duration: 6000 });
    }
  }
  return <SpotDepositSummary>
    <div className="ml-auto flex flex-wrap items-center gap-2">
      {!needsWallet && payment?.state === "unpaid" && !statusError && <Button type="button" variant={newId ? "default" : "secondary"} disabled={depositBusy} onClick={() => handleDeposit(true)}>Recover previous fee</Button>}
      {!needsWallet && pending && !fee.canPrompt && (!fee.busy || fee.recovering) && <RecoverSpotTransfer recover={fee.recover} checking={fee.recovering} />}
      {needsWallet ? <Button type="button" onClick={connect} disabled={!connect}>Connect wallet</Button>
        : paid ? <DepositedBadge />
        : <Button type="button" variant={newId ? "secondary" : "default"} onClick={() => handleDeposit()} aria-busy={depositBusy} disabled={depositBusy || (pending && !retry && !fee.canPrompt)}>
          {newId ? "Pay for new ID" : "Deposit"}
          {depositBusy && <LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
        </Button>}
    </div>
  </SpotDepositSummary>;
}
