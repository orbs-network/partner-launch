import { useRef, useState } from "react";
import { toast } from "sonner";
import type { DepositProgress } from "../perps-deposit";

const messages: Record<DepositProgress["step"], string> = {
  checking: "Checking your account…",
  switching: "Waiting for network switch…",
  "approval-sign": "Confirm the USDC approval in your wallet…",
  "approval-confirm": "Confirming USDC approval…",
  "deposit-sign": "Confirm the deposit in your wallet…",
  "deposit-confirm": "Confirming your deposit…",
  "affiliate-sign": "Sign to create your affiliate ID…",
  "affiliate-submit": "Creating your affiliate ID…",
  "trading-sign": "Sign to register a session…",
  "trading-submit": "Registering your session…",
  "setup-sign": "Confirm your setup in your wallet…",
};

/** Keep one attempt's progress available while its dialog is hidden. */
export function useDepositProgress(attemptId: () => string | undefined) {
  const [progress, setProgressState] = useState<DepositProgress | null>(null);
  const [open, setOpen] = useState(false);
  const hidden = useRef(false);
  const current = useRef<DepositProgress | null>(null);
  function showToast(value: DepositProgress) {
    const id = attemptId();
    if (!id) return;
    toast.loading(messages[value.step], { id, duration: Infinity, dismissible: false, closeButton: false,
      action: { label: "View progress", onClick: reopen } });
  }
  function reopen() {
    if (!current.current) return;
    hidden.current = false;
    const id = attemptId();
    if (id) toast.dismiss(id);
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
    if (!value) { setOpen(false); return; }
    if (hidden.current) showToast(value);
    else setOpen(true);
  }
  function start(value: DepositProgress) {
    hidden.current = false;
    setProgress(value);
  }
  return { progress, open, close, reopen, setProgress, start };
}
