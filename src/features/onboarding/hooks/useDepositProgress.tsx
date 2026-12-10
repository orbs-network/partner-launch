import { ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { DepositProgress } from "../perps-deposit";

const creatingDexId = "Preparing your Dex ID request…";
const pendingToastOptions = { duration: Infinity, dismissible: false, closeButton: false };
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
    toast.loading(loadingMessage ?? messages[value.step], {
      ...pendingToastOptions,
      id: activeToast.current,
      action: showsProgressDialog(value) ? (
        <Button type="button" variant="secondary" size="sm" onClick={reopen} data-focus-style="outline"
          className="relative ms-auto gap-1 rounded-full text-[13px] font-semibold ring-1 ring-inset ring-(--link)/20 after:absolute after:inset-x-0 after:-inset-y-1.5">
          View progress <ChevronRight className="size-3.5" aria-hidden="true" />
        </Button>
      ) : undefined,
    });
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
    showToast(current.current);
    setOpen(false);
  }
  function setProgress(value: DepositProgress | null, confirmationToastId?: string) {
    current.current = value;
    setProgressState(value);
    if (!value) { setOpen(false); dismissProgressToast(); return; }
    if (value.step === "deposit-confirm") {
      dismissProgressToast();
      // The receipt handler updates this toast after verification, even if the wallet mutation has finished.
      const id = confirmationToastId ?? attemptId();
      if (id) toast.loading(loadingMessage ?? messages[value.step], { ...pendingToastOptions, id, description: undefined, action: undefined });
      setOpen(false);
      return;
    }
    if (hidden.current || !showsProgressDialog(value)) {
      showToast(value);
      setOpen(false);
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
