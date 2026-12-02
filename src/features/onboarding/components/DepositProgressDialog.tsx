import { CheckCircle2, Circle, LoaderCircle, X } from "lucide-react";
import { useState, type RefObject } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { chainById } from "@/config/chains";
import type { DepositProgress } from "../perps-deposit";

export function DepositProgressDialog({ progress, chainId, open, onClose, returnFocusRef }: { progress: DepositProgress | null; chainId: number | null; open: boolean; onClose: () => void; returnFocusRef?: RefObject<HTMLButtonElement | null> }) {
  const [lastProgress, setLastProgress] = useState(progress);
  if (progress && progress !== lastProgress) setLastProgress(progress);
  const displayedProgress = progress ?? lastProgress;
  const chain = chainById(chainId);
  const checking = displayedProgress?.step === "checking";
  const skipDeposit = displayedProgress?.depositRequired === false;
  const afterDeposit = displayedProgress?.step === "affiliate-sign" || displayedProgress?.step === "affiliate-submit" || displayedProgress?.step === "trading-sign" || displayedProgress?.step === "trading-submit";
  const approvalDone = displayedProgress?.step === "deposit-sign" || displayedProgress?.step === "deposit-confirm" || afterDeposit;
  const approvalActive = displayedProgress?.step === "approval-sign" || displayedProgress?.step === "approval-confirm";
  const depositActive = displayedProgress?.step === "deposit-sign" || displayedProgress?.step === "deposit-confirm";
  const tradingActive = displayedProgress?.step === "trading-sign" || displayedProgress?.step === "trading-submit";
  const affiliateActive = displayedProgress?.step === "affiliate-sign" || displayedProgress?.step === "affiliate-submit";
  const setupActive = displayedProgress?.step === "setup-sign";
  const description = setupActive ? "Sign this message in your wallet to confirm your setup. No funds will be transferred." : displayedProgress?.step === "switching" ? "Switch networks in your wallet to continue." : tradingActive ? "Register a session key to create your affiliate ID. This may replace an existing session on this network." : displayedProgress?.step.endsWith("confirm") || displayedProgress?.step.endsWith("submit") ? "Waiting for confirmation." : affiliateActive ? "Sign to create this affiliate ID for your wallet." : "You will need to sign this transaction in your wallet.";
  const rows = [
    ...(displayedProgress?.approvalRequired ? [{ label: "Approve USDC", state: approvalDone ? "done" : approvalActive ? "active" : "waiting", status: approvalDone ? "Confirmed" : displayedProgress.step === "approval-confirm" ? "Confirming…" : approvalActive ? "Signing..." : "Not signed" }] : []),
    ...(!skipDeposit ? [{ label: "Deposit USDC", state: afterDeposit ? "done" : depositActive ? "active" : "waiting", status: afterDeposit ? "Confirmed" : displayedProgress?.step === "deposit-confirm" ? "Confirming…" : depositActive ? "Signing..." : "Not signed" }] : []),
    ...(displayedProgress?.tradingRequired ? [{ label: "Register session", state: tradingActive ? "active" : affiliateActive ? "done" : "waiting", status: displayedProgress.step === "trading-sign" ? "Signing..." : displayedProgress.step === "trading-submit" ? "Registering…" : affiliateActive ? "Registered" : "Not signed" }] : []),
    ...(displayedProgress?.affiliateRequired ? [{ label: "Create affiliate ID", state: affiliateActive ? "active" : "waiting", status: displayedProgress.step === "affiliate-submit" ? "Creating…" : displayedProgress.step === "affiliate-sign" ? "Signing..." : "Not signed" }] : []),
    ...(setupActive ? [{ label: "Confirm setup", state: "active", status: "Signing..." }] : []),
  ];
  return <Dialog open={open && !!progress} dismissible={false}>
    <DialogContent showCloseButton={false} onCloseAutoFocus={event => { if (returnFocusRef?.current && !returnFocusRef.current.disabled) { event.preventDefault(); returnFocusRef.current.focus(); } }} onEscapeKeyDown={event => event.preventDefault()} onPointerDownOutside={event => event.preventDefault()} className="w-[480px] max-w-[calc(100vw-32px)] px-5 pt-14 pb-4 sm:px-6 sm:pt-14 sm:pb-4">
      <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Close progress" className="absolute top-3 right-3 size-11 max-[720px]:size-11"><X size={19} aria-hidden="true" /></Button>
      <DialogTitle className="px-10 text-center text-xl font-semibold sm:text-2xl">{skipDeposit ? "Confirm your setup" : <>Deposit USDC{chain ? ` from ${chain.id === 42161 ? "Arbitrum" : chain.name}` : ""}</>}</DialogTitle>
      {checking ? <>
        <DialogDescription className="sr-only">{skipDeposit ? "Checking affiliate ID availability." : "Checking your USDC balance and allowance."}</DialogDescription>
        <div role="status" aria-label={skipDeposit ? "Checking affiliate ID availability" : "Checking your USDC balance and allowance"} className="mt-5 grid justify-items-center">
          <Skeleton className="size-12 rounded-full" /><Skeleton className="mt-3 h-5 w-36 rounded-md" /><Skeleton className="mt-2 h-3.5 w-64 max-w-[90%] rounded-md" />
          <div className="mt-5 flex h-14 w-full items-center gap-3 rounded-xl bg-(--control-bg) px-4"><Skeleton className="size-[18px] shrink-0 rounded-full" /><Skeleton className="h-3.5 w-28 rounded-md" /><Skeleton className="ml-auto h-3 w-16 rounded-md" /></div>
        </div>
      </> : <>
      <div className="mx-auto mt-5 flex size-12 items-center justify-center rounded-full bg-(--primary-soft) text-(--link)" aria-hidden="true"><LoaderCircle size={24} className="animate-spin motion-reduce:animate-none" /></div>
      <p className="mt-3 text-center text-base font-semibold">{displayedProgress?.step.endsWith("confirm") ? "Confirming transaction" : afterDeposit || setupActive ? "Sign request" : "Sign Transactions"}</p>
      <DialogDescription className="mt-1.5 text-center text-sm leading-relaxed text-(--muted)">{description}</DialogDescription>
      <ol className="mt-4 grid list-none gap-2 p-0" aria-label={setupActive ? "Setup confirmation" : skipDeposit ? "Affiliate setup steps" : "Deposit steps"} aria-live="polite">
        {rows.map(row => <li key={row.label} className="flex min-h-14 items-center gap-3 rounded-xl bg-(--control-bg) px-4 py-3 text-sm">
          {row.state === "done" ? <CheckCircle2 size={18} className="shrink-0 text-(--link)" aria-hidden="true" /> : row.state === "active" ? <LoaderCircle size={18} className="shrink-0 animate-spin text-(--link) motion-reduce:animate-none" aria-hidden="true" /> : <Circle size={18} className="shrink-0 text-(--muted)" aria-hidden="true" />}
          <span className="min-w-0 flex-1 font-medium">{row.label}</span><span className="text-right text-xs text-(--muted)">{row.status}</span>
        </li>)}
      </ol>
      </>}
    </DialogContent>
  </Dialog>;
}
