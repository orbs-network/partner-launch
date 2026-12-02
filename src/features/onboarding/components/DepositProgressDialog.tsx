import { CheckCircle2, Circle, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { chainById } from "@/config/chains";
import type { DepositProgress } from "../perps-deposit";

export function DepositProgressDialog({ progress, chainId }: { progress: DepositProgress | null; chainId: number | null }) {
  const [lastProgress, setLastProgress] = useState(progress);
  if (progress && progress !== lastProgress) setLastProgress(progress);
  const displayedProgress = progress ?? lastProgress;
  const chain = chainById(chainId);
  const checking = displayedProgress?.step === "checking";
  const approvalDone = displayedProgress?.step === "deposit-sign" || displayedProgress?.step === "deposit-confirm";
  const approvalActive = displayedProgress?.step === "approval-sign" || displayedProgress?.step === "approval-confirm";
  const depositActive = displayedProgress?.step === "deposit-sign" || displayedProgress?.step === "deposit-confirm";
  const description = displayedProgress?.step === "switching" ? "Switch networks in your wallet to continue." : displayedProgress?.step.endsWith("confirm") ? "Waiting for the network to confirm your transaction." : "You will need to sign this transaction in your wallet.";
  const rows = [
    ...(displayedProgress?.approvalRequired ? [{ label: "Approve USDC", state: approvalDone ? "done" : approvalActive ? "active" : "waiting", status: approvalDone ? "Confirmed" : displayedProgress.step === "approval-confirm" ? "Confirming…" : approvalActive ? "Signing..." : "Not signed" }] : []),
    { label: "Deposit USDC", state: depositActive ? "active" : "waiting", status: displayedProgress?.step === "deposit-confirm" ? "Confirming…" : depositActive ? "Signing..." : "Not signed" },
  ];
  return <Dialog open={!!progress} dismissible={!progress}>
    <DialogContent showCloseButton={false} onEscapeKeyDown={event => event.preventDefault()} onPointerDownOutside={event => event.preventDefault()} className="w-[480px] max-w-[calc(100vw-32px)] p-5 sm:p-6">
      <DialogTitle className="text-center text-xl font-semibold sm:text-2xl">Deposit USDC{chain ? ` from ${chain.id === 42161 ? "Arbitrum" : chain.name}` : ""}</DialogTitle>
      {checking ? <>
        <DialogDescription className="sr-only">Checking your USDC balance and allowance.</DialogDescription>
        <div role="status" aria-label="Checking your USDC balance and allowance" className="mt-5 grid justify-items-center">
          <Skeleton className="size-12 rounded-full" /><Skeleton className="mt-3 h-5 w-36 rounded-md" /><Skeleton className="mt-2 h-3.5 w-64 max-w-[90%] rounded-md" />
          <div className="mt-5 grid w-full gap-2">{[0, 1].map(row => <div key={row} className="flex h-14 items-center gap-3 rounded-xl bg-(--control-bg) px-4"><Skeleton className="size-[18px] shrink-0 rounded-full" /><Skeleton className="h-3.5 w-28 rounded-md" /><Skeleton className="ml-auto h-3 w-16 rounded-md" /></div>)}</div>
        </div>
      </> : <>
      <div className="mx-auto mt-5 flex size-12 items-center justify-center rounded-full bg-(--primary-soft) text-(--link)" aria-hidden="true"><LoaderCircle size={24} className="animate-spin motion-reduce:animate-none" /></div>
      <p className="mt-3 text-center text-base font-semibold">{displayedProgress?.step.endsWith("confirm") ? "Confirming transaction" : "Sign Transactions"}</p>
      <DialogDescription className="mt-1.5 text-center text-sm leading-relaxed text-(--muted)">{description}</DialogDescription>
      <ol className="mt-4 grid list-none gap-2 p-0" aria-label="Deposit steps" aria-live="polite">
        {rows.map(row => <li key={row.label} className="flex min-h-14 items-center gap-3 rounded-xl bg-(--control-bg) px-4 py-3 text-sm">
          {row.state === "done" ? <CheckCircle2 size={18} className="shrink-0 text-(--link)" aria-hidden="true" /> : row.state === "active" ? <LoaderCircle size={18} className="shrink-0 animate-spin text-(--link) motion-reduce:animate-none" aria-hidden="true" /> : <Circle size={18} className="shrink-0 text-(--muted)" aria-hidden="true" />}
          <span className="min-w-0 flex-1 font-medium">{row.label}</span><span className="text-right text-xs text-(--muted)">{row.status}</span>
        </li>)}
      </ol>
      </>}
    </DialogContent>
  </Dialog>;
}
