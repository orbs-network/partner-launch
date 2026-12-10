import { CheckCircle2, Circle, LoaderCircle, X } from "lucide-react";
import { useState, type RefObject } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

const stepRowClass = "flex min-h-14 items-center gap-3 rounded-xl bg-(--control-bg) px-4 py-3 text-sm";

function ProgressSkeleton({ label }: { label: string }) {
  return <div role="status" aria-label={label} aria-busy="true" className="mt-5">
    <DialogDescription className="sr-only">{label}</DialogDescription>
    <Skeleton className="mx-auto size-12 rounded-full" />
    <div className="mt-3 flex min-h-6 items-center justify-center">
      <Skeleton className="h-4 w-32" />
    </div>
    <div className="mt-1.5 flex min-h-6 items-center justify-center">
      <Skeleton className="h-3.5 w-64 max-w-full" />
    </div>
    <div className={`mt-4 ${stepRowClass}`}>
      <Skeleton className="size-[18px] shrink-0 rounded-full" />
      <Skeleton className="h-3.5 w-24" />
      <Skeleton className="ml-auto h-3 w-12" />
    </div>
  </div>;
}

export interface WalletProgress {
  title: string;
  heading: string;
  description?: string;
  checkingLabel?: string;
  listLabel: string;
  rows: { label: string; state: "done" | "active" | "waiting"; status: string }[];
}

export function WalletProgressDialog({ progress, onClose, returnFocusRef }: {
  progress: WalletProgress | null;
  onClose: () => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
}) {
  // Keep the last visible step on screen during the dialog’s exit animation.
  const [lastProgress, setLastProgress] = useState(progress);
  if (progress && progress !== lastProgress) setLastProgress(progress);
  const displayed = progress ?? lastProgress;
  const PhaseHeading = displayed?.description ? "p" : DialogDescription;
  return <Dialog open={!!progress} dismissible={!progress}>
    <DialogContent showCloseButton={false} onCloseAutoFocus={event => { if (returnFocusRef?.current && !returnFocusRef.current.matches(":disabled")) { event.preventDefault(); returnFocusRef.current.focus(); } }} onEscapeKeyDown={event => event.preventDefault()} onPointerDownOutside={event => event.preventDefault()} className="w-[480px] max-w-[calc(100vw-32px)] px-5 pt-14 pb-4 sm:px-6 sm:pt-14 sm:pb-4">
      <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Close progress" data-focus-style="background" className="absolute top-3 right-3 size-11 focus-visible:bg-(--control-hover) max-[720px]:size-11"><X size={19} aria-hidden="true" /></Button>
      <DialogTitle className="px-10 text-center text-xl font-semibold sm:text-2xl">{displayed?.title}</DialogTitle>
      {displayed?.checkingLabel ? <ProgressSkeleton label={displayed.checkingLabel} /> : <>
        <div className="mx-auto mt-5 flex size-12 items-center justify-center rounded-full bg-(--primary-soft) text-(--link)" aria-hidden="true"><LoaderCircle size={24} className="animate-spin motion-reduce:animate-none" /></div>
        <PhaseHeading className="mt-3 text-center text-base font-semibold text-inherit">{displayed?.heading}</PhaseHeading>
        {displayed?.description && <DialogDescription className="mt-1.5 text-center text-sm leading-relaxed text-(--muted)">{displayed.description}</DialogDescription>}
        <ol className="mt-4 grid list-none gap-2 p-0" aria-label={displayed?.listLabel} aria-live="polite">
          {displayed?.rows.map(row => <li key={row.label} className={stepRowClass} aria-current={row.state === "active" ? "step" : undefined}>
            {row.state === "done" ? <CheckCircle2 size={18} className="shrink-0 text-(--link)" aria-hidden="true" /> : row.state === "active" ? <LoaderCircle size={18} className="shrink-0 animate-spin text-(--link) motion-reduce:animate-none" aria-hidden="true" /> : <Circle size={18} className="shrink-0 text-(--muted)" aria-hidden="true" />}
            <span className="min-w-0 flex-1 font-medium">{row.label}</span>
            <span className="shrink-0 text-right text-xs text-(--muted)">{row.status}</span>
          </li>)}
        </ol>
      </>}
    </DialogContent>
  </Dialog>;
}
