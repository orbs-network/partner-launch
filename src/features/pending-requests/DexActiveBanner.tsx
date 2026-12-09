import { CircleCheck, X } from "lucide-react";
import { WorkspaceBanner } from "./WorkspaceBanner";
import { useState } from "react";
import { Button } from "@/components/ui/button";

function DismissibleBanner({ dismissalKey, message, dismissLabel }: { dismissalKey: string; message: string; dismissLabel: string }) {
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(dismissalKey) === "1"; }
    catch { return false; }
  });
  if (dismissed) return null;

  function dismiss() {
    setDismissed(true);
    try { localStorage.setItem(dismissalKey, "1"); }
    catch { /* Keep the dismissal for this view when storage is unavailable. */ }
  }

  return <WorkspaceBanner icon={CircleCheck} action={
    <Button type="button" variant="ghost" size="icon" className="size-11 text-current max-[720px]:size-11"
      aria-label={dismissLabel} onClick={dismiss}><X size={16} aria-hidden="true" /></Button>
  }>{message}</WorkspaceBanner>;
}

export function DexActiveBanner({ dismissalKey }: { dismissalKey: string }) {
  return <DismissibleBanner dismissalKey={dismissalKey} message="Your DEX is active." dismissLabel="Dismiss DEX active banner" />;
}

export function DexApprovalBanner({ dismissalKey }: { dismissalKey: string }) {
  return <DismissibleBanner dismissalKey={dismissalKey} message="DEX ID approved" dismissLabel="Dismiss DEX ID approval banner" />;
}
