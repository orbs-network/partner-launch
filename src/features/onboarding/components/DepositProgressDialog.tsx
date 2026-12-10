import type { RefObject } from "react";
import { chainById } from "@/config/supported-chains";
import type { DepositProgress } from "../perps-deposit";
import { WalletProgressDialog, type WalletProgress } from "./WalletProgressDialog";

const stepInstructions: Partial<Record<DepositProgress["step"], [string, string]>> = {
  "approval-sign": ["Approve USDC", "Confirm the USDC allowance in your wallet."],
  switching: ["Switch network", "Confirm the network switch in your wallet."],
  "approval-confirm": ["Confirming approval", "Waiting for the USDC approval to confirm on the network."],
};

interface DepositProgressDialogProps {
  progress: DepositProgress | null;
  chainId: number | null;
  open: boolean;
  onClose: () => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
  feePayment?: boolean;
  transferDescription?: string;
}

export function DepositProgressDialog({ progress, chainId, open, onClose, returnFocusRef, feePayment = false, transferDescription = "Confirm this transaction in your wallet." }: DepositProgressDialogProps) {
  const chain = chainById(chainId);
  const skipDeposit = progress?.depositRequired === false;
  const confirmingApproval = progress?.step === "approval-confirm";
  const approvalActive = progress?.step === "approval-sign" || confirmingApproval;
  const depositActive = progress?.step === "deposit-sign";
  const tradingActive = progress?.step === "trading-sign" || progress?.step === "trading-submit";
  const affiliateActive = progress?.step === "affiliate-sign" || progress?.step === "affiliate-submit";
  const afterDeposit = tradingActive || affiliateActive;
  const approvalDone = depositActive || afterDeposit;
  const [heading, description] = skipDeposit
    ? ["Sign request", "Confirm your Dex ID and trading fee share in your wallet. The Orbs team will activate the ID manually within 24 hours."]
    : (progress && stepInstructions[progress.step]) ?? ["Sign transaction", transferDescription];
  const rows: WalletProgress["rows"] = [
    ...(progress?.approvalRequired ? [{ label: "Approve USDC", state: approvalDone ? "done" : approvalActive ? "active" : "waiting", status: approvalDone ? "Confirmed" : confirmingApproval ? "Confirming…" : approvalActive ? "Signing..." : "Not signed" }] as const : []),
    ...(!skipDeposit ? [{ label: feePayment ? "Pay deployment fee" : "Deposit USDC", state: afterDeposit ? "done" : depositActive ? "active" : "waiting", status: afterDeposit ? "Confirmed" : depositActive ? "Signing..." : "Not signed" }] as const : []),
    ...(progress?.tradingRequired ? [{ label: "Enable connection", state: tradingActive ? "active" : affiliateActive ? "done" : "waiting", status: affiliateActive ? "Enabled" : tradingActive ? "Signing…" : "Not signed" }] as const : []),
    ...(progress?.affiliateRequired ? [{ label: "Request Dex ID", state: affiliateActive ? "active" : "waiting", status: affiliateActive ? "Signing…" : "Not signed" }] as const : []),
  ];
  return <WalletProgressDialog onClose={onClose} returnFocusRef={returnFocusRef} progress={open && progress ? {
    title: skipDeposit ? "Request Dex ID" : feePayment ? "Submit fee on Arbitrum" : `Deposit USDC${chain ? ` from ${chain.id === 42161 ? "Arbitrum" : chain.name}` : ""}`,
    heading, description, rows,
    checkingLabel: progress.step === "checking" ? (feePayment ? "Checking fee payment" : "Checking deposit details") : undefined,
    listLabel: skipDeposit ? "Affiliate setup steps" : feePayment ? "Payment steps" : "Deposit steps",
  } : null} />;
}
