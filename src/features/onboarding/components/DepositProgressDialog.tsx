import { CheckCircle2, Circle, LoaderCircle, X } from "lucide-react";
import { useState, type RefObject } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { chainById } from "@/config/chains";
import type { DepositProgress } from "../perps-deposit";

const stepRowClass = "flex min-h-14 items-center gap-3 rounded-xl bg-(--control-bg) px-4 py-3 text-sm";

const stepInstructions: Partial<Record<DepositProgress["step"], [string, string]>> = {
  switching: ["Switch network", "Confirm the network switch in your wallet."],
  "approval-confirm": ["Confirming approval", "Waiting for the USDC approval to confirm on the network."],
  "trading-sign": ["Sign request", "Register a session key to create your Affiliate ID. This may replace an existing session on this network."],
  "trading-submit": ["Registering your session", "Once your session is registered, your wallet will ask you to sign for your Affiliate ID."],
  "affiliate-sign": ["Sign request", "Sign to create this Affiliate ID for your wallet."],
};

function DepositCheckSkeleton() {
  return <div role="status" aria-label="Checking deposit details" aria-busy="true" className="mt-5">
    <DialogDescription className="sr-only">Checking the network, USDC balance and spending allowance.</DialogDescription>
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

export function DepositProgressDialog({ progress, chainId, open, onClose, returnFocusRef }: { progress: DepositProgress | null; chainId: number | null; open: boolean; onClose: () => void; returnFocusRef?: RefObject<HTMLButtonElement | null> }) {
  const visibleProgress = open ? progress : null;
  const [lastProgress, setLastProgress] = useState(visibleProgress);
  if (visibleProgress && visibleProgress !== lastProgress) setLastProgress(visibleProgress);
  const displayedProgress = visibleProgress ?? lastProgress;
  const chain = chainById(chainId);
  const skipDeposit = displayedProgress?.depositRequired === false;
  const confirmingApproval = displayedProgress?.step === "approval-confirm";
  const approvalActive = displayedProgress?.step === "approval-sign" || confirmingApproval;
  const depositActive = displayedProgress?.step === "deposit-sign";
  const registering = displayedProgress?.step === "trading-submit";
  const tradingActive = displayedProgress?.step === "trading-sign" || registering;
  const affiliateActive = displayedProgress?.step === "affiliate-sign";
  const afterDeposit = tradingActive || affiliateActive;
  const approvalDone = depositActive || afterDeposit;
  const [heading, description] = (displayedProgress && stepInstructions[displayedProgress.step]) ??
    ["Sign transaction", "Confirm this transaction in your wallet."];
  const rows = [
    ...(displayedProgress?.approvalRequired ? [{ label: "Approve USDC", state: approvalDone ? "done" : approvalActive ? "active" : "waiting", status: approvalDone ? "Confirmed" : confirmingApproval ? "Confirming…" : approvalActive ? "Signing..." : "Not signed" }] : []),
    ...(!skipDeposit ? [{ label: "Deposit USDC", state: afterDeposit ? "done" : depositActive ? "active" : "waiting", status: afterDeposit ? "Confirmed" : depositActive ? "Signing..." : "Not signed" }] : []),
    ...(displayedProgress?.tradingRequired ? [{ label: "Register session", state: tradingActive ? "active" : affiliateActive ? "done" : "waiting", status: registering ? "Registering…" : tradingActive ? "Signing..." : affiliateActive ? "Registered" : "Not signed" }] : []),
    ...(displayedProgress?.affiliateRequired ? [{ label: "Create Affiliate ID", state: affiliateActive ? "active" : "waiting", status: affiliateActive ? "Signing..." : "Not signed" }] : []),
  ];
  return <Dialog open={!!visibleProgress} dismissible={false}>
    <DialogContent showCloseButton={false} onCloseAutoFocus={event => { if (returnFocusRef?.current && !returnFocusRef.current.disabled) { event.preventDefault(); returnFocusRef.current.focus(); } }} onEscapeKeyDown={event => event.preventDefault()} onPointerDownOutside={event => event.preventDefault()} className="w-[480px] max-w-[calc(100vw-32px)] px-5 pt-14 pb-4 sm:px-6 sm:pt-14 sm:pb-4">
      <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Close progress" className="absolute top-3 right-3 size-11 max-[720px]:size-11"><X size={19} aria-hidden="true" /></Button>
      <DialogTitle className="px-10 text-center text-xl font-semibold sm:text-2xl">{skipDeposit ? "Create Affiliate ID" : <>Deposit USDC{chain ? ` from ${chain.id === 42161 ? "Arbitrum" : chain.name}` : ""}</>}</DialogTitle>
      {displayedProgress?.step === "checking" ? <DepositCheckSkeleton /> : <>
        <div className="mx-auto mt-5 flex size-12 items-center justify-center rounded-full bg-(--primary-soft) text-(--link)" aria-hidden="true"><LoaderCircle size={24} className="animate-spin motion-reduce:animate-none" /></div>
        <p className="mt-3 text-center text-base font-semibold">{heading}</p>
        <DialogDescription className="mt-1.5 text-center text-sm leading-relaxed text-(--muted)">{description}</DialogDescription>
        <ol className="mt-4 grid list-none gap-2 p-0" aria-label={skipDeposit ? "Affiliate setup steps" : "Deposit steps"} aria-live="polite">
          {rows.map(row => <li key={row.label} className={stepRowClass}>
            {row.state === "done" ? <CheckCircle2 size={18} className="shrink-0 text-(--link)" aria-hidden="true" /> : row.state === "active" ? <LoaderCircle size={18} className="shrink-0 animate-spin text-(--link) motion-reduce:animate-none" aria-hidden="true" /> : <Circle size={18} className="shrink-0 text-(--muted)" aria-hidden="true" />}
            <span className="min-w-0 flex-1 font-medium">{row.label}</span><span className="text-right text-xs text-(--muted)">{row.status}</span>
          </li>)}
        </ol>
      </>}
    </DialogContent>
  </Dialog>;
}
