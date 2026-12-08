import { CircleCheck, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

function DismissibleBanner({ dismissalKey, message, dismissLabel, colors }: { dismissalKey: string; message: string; dismissLabel: string; colors: string }) {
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

  return <div className={`mb-4 flex items-center justify-between gap-3 rounded-xl py-1 pr-1 pl-4 ${colors}`}>
    <p role="status" className="flex items-center gap-3 text-sm font-medium">
      <CircleCheck size={18} className="shrink-0" aria-hidden="true" />{message}
    </p>
    <Button type="button" variant="ghost" size="icon" className="size-11 text-current max-[720px]:size-11"
      aria-label={dismissLabel} onClick={dismiss}><X size={16} aria-hidden="true" /></Button>
  </div>;
}

export function DexActiveBanner({ dismissalKey }: { dismissalKey: string }) {
  return <DismissibleBanner dismissalKey={dismissalKey} message="Your DEX is active." dismissLabel="Dismiss DEX active banner"
    colors="bg-(--primary-soft) text-(--link)" />;
}

export function DexApprovalBanner({ dismissalKey, colors }: { dismissalKey: string; colors: string }) {
  return <DismissibleBanner dismissalKey={dismissalKey} message="DEX ID approved" dismissLabel="Dismiss DEX ID approval banner"
    colors={`border ${colors}`} />;
}
