import { LoaderCircle } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { toast } from "sonner";
import { useMountedRef } from "@/hooks/useMountedRef";
import { fundingError } from "../funding";
import type { Hash } from "viem";
import { arbitrum } from "viem/chains";
import { Button } from "@/components/ui/button";
import { safeStorage } from "../state/storage";
import { SpotDepositSummary } from "./SpotDepositSummary";
import { spotDepositLoadingMessage, type useSpotDeploymentFee } from "./useSpotDeploymentFee";

function depositErrorMessage(error: unknown) {
  if (error instanceof Error && error.name === "TimeoutError") {
    return "The payment request timed out. Check your wallet activity before trying again.";
  }
  return fundingError(error);
}

function explorerLink(hash?: Hash) {
  if (!hash) return undefined;
  return <a href={`${arbitrum.blockExplorers.default.url}/tx/${hash}`} target="_blank" rel="noopener noreferrer"
    className="font-medium text-(--link) underline underline-offset-2">View on explorer</a>;
}

export function SpotPaymentFeedback({ fee, onDeposit, connect, needsWallet }: {
  fee: ReturnType<typeof useSpotDeploymentFee>; onDeposit: () => Promise<void>;
  connect?: () => void; needsWallet: boolean;
}) {
  const { payment, statusError } = fee;
  const retryHintId = useId();
  const pending = payment?.state === "pending";
  const paid = payment?.state === "paid" && !statusError;
  const retry = !!statusError;
  const submitted = pending && !!payment.hash;
  const confirming = !needsWallet && pending && (submitted || !fee.busy) &&
    !statusError;
  const depositBusy = fee.busy || fee.checking || confirming;
  const showRetryHint = retry && !needsWallet && !confirming;
  const mounted = useMountedRef();
  const attemptErrorToast = useRef<string | number>(undefined);
  const confirmingHash = useRef<Hash | undefined>(undefined);
  const transactionHash = payment?.hash;
  const toastId = fee.paymentToastId(transactionHash ?? payment?.revertedHash);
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
      toast.error("The transfer failed. You can try paying again.", { id: toastId, description: explorerLink(payment.revertedHash),
        duration: 6000, dismissible: true, closeButton: true });
    } else if (statusError && !needsWallet) {
      toast.error(depositErrorMessage(statusError), { id: toastId, description: explorerLink(transactionHash ?? previousHash),
        duration: 6000, dismissible: true, closeButton: true });
    } else if (paid && !needsWallet && receiptHash) {
      const key = `partner-portal-spot-receipt-dismissed:${receiptHash.toLowerCase()}`;
      if (safeStorage.getItem(key) === "1") {
        toast.dismiss(toastId);
        return;
      }
      const rememberDismissal = () => { safeStorage.setItem(key, "1"); };
      toast.success("Transaction successful.", { id: toastId, description: explorerLink(receiptHash),
        duration: 5000, dismissible: true, closeButton: true, onDismiss: rememberDismissal, onAutoClose: rememberDismissal });
    } else {
      toast.dismiss(toastId);
    }
  }, [confirming, statusError, needsWallet, paid, toastId, transactionHash, payment?.revertedHash]);
  useEffect(() => () => { toast.dismiss(toastId); }, [toastId]);

  function dismissAttemptError() {
    if (attemptErrorToast.current !== undefined) toast.dismiss(attemptErrorToast.current);
    attemptErrorToast.current = undefined;
  }
  useEffect(() => dismissAttemptError, []);

  async function handleDeposit() {
    dismissAttemptError();
    toast.dismiss(toastId);
    if (retry) {
      await fee.retry();
      return;
    }
    try { await onDeposit(); }
    catch (cause) {
      // A status refresh can dismiss its own toast while the wallet error is being shown.
      if (mounted.current) attemptErrorToast.current = toast.error(depositErrorMessage(cause), { duration: 6000 });
    }
  }
  return <SpotDepositSummary paid={paid && !needsWallet}>
    <Button type="button" size="sm" className="min-h-[46px] w-full rounded-[12px]"
      onClick={needsWallet ? connect : handleDeposit} aria-describedby={showRetryHint ? retryHintId : undefined}
      aria-busy={depositBusy} disabled={needsWallet ? !connect : depositBusy || (pending && !retry)}>
      {needsWallet ? "Connect wallet" : retry ? "Check payment" : depositBusy ? "Payment in progress…" : "Submit fee"}
      {depositBusy && <LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
    </Button>
    {showRetryHint && <p id={retryHintId} role="status" className="w-full text-sm text-(--warning-text)">
      We couldn’t verify your payment. Check its status again before paying.
    </p>}
  </SpotDepositSummary>;
}
