import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { DepositProgress } from "../perps-deposit";

const creatingDexId = "Preparing your DEX ID request…";
const messages: Record<DepositProgress["step"], string> = {
  connecting: "Connect your wallet to continue…",
  checking: "Checking your account…",
  switching: "Waiting for network switch…",
  "approval-sign": "Confirm the USDC approval in your wallet…",
  "approval-confirm": "Confirming USDC approval…",
  "deposit-sign": "Confirm the deposit in your wallet…",
  "deposit-confirm": "Confirming your deposit…",
  "affiliate-sign": creatingDexId,
  "affiliate-submit": creatingDexId,
  "trading-sign": creatingDexId,
  "trading-submit": creatingDexId,
};

function showsProgressDialog(progress: DepositProgress | null) {
  return !!progress && (progress.step === "checking" || progress.step === "switching" ||
    progress.step.endsWith("-sign") || progress.step === "approval-confirm" || progress.step.endsWith("-submit"));
}

/** Keep one attempt's progress available while its dialog is hidden. */
export function useDepositProgress(attemptId: () => string | undefined, loadingMessage?: string) {
  const [progress, setProgressState] = useState<DepositProgress | null>(null);
  const [open, setOpen] = useState(false);
  const hidden = useRef(false);
  const current = useRef<DepositProgress | null>(null);
  const activeToast = useRef<string | undefined>(undefined);
  const toastSequence = useRef(0);
  function dismissProgressToast() {
    if (activeToast.current) toast.dismiss(activeToast.current);
    activeToast.current = undefined;
  }
  useEffect(() => dismissProgressToast, []);
  function showToast(value: DepositProgress) {
    const id = attemptId();
    if (!id) return;
    activeToast.current ??= `${id}-progress-${++toastSequence.current}`;
    toast.loading(loadingMessage ?? messages[value.step], { id: activeToast.current, duration: Infinity, dismissible: false, closeButton: false,
      action: showsProgressDialog(value) ? { label: "View progress", onClick: reopen } : undefined });
  }
  function reopen() {
    if (!showsProgressDialog(current.current)) return;
    hidden.current = false;
    dismissProgressToast();
    setOpen(true);
  }
  function close() {
    if (!current.current) return;
    hidden.current = true;
    setOpen(false);
    showToast(current.current);
  }
  function setProgress(value: DepositProgress | null) {
    current.current = value;
    setProgressState(value);
    if (!value) { setOpen(false); dismissProgressToast(); return; }
    if (value.step === "deposit-confirm") {
      setOpen(false);
      dismissProgressToast();
      return;
    }
    if (hidden.current || !showsProgressDialog(value)) {
      setOpen(false);
      showToast(value);
    } else {
      dismissProgressToast();
      setOpen(true);
    }
  }
  function start(value: DepositProgress | null) {
    hidden.current = false;
    setProgress(value);
  }
  return { progress, open, close, reopen, canReopen: !open && showsProgressDialog(progress), setProgress, start };
}
