import type { Address } from "viem";
import { readDepositReceipt, type DepositReceiptSummary } from "./deposit-receipt-summary";

function receiptKey(chainId: number, payer: Address) {
  return `perps-reported-receipt-v1:${chainId}:${payer.toLowerCase()}`;
}

export function rememberDepositReceipt(receipt: DepositReceiptSummary) {
  try {
    localStorage.setItem(receiptKey(receipt.chainId, receipt.from), JSON.stringify(receipt));
  } catch { /* The active setup draft also retains its receipt. */ }
}

export function previousDepositReceipt(chainId: number, payer: Address) {
  try {
    const saved = localStorage.getItem(receiptKey(chainId, payer));
    if (saved) return readDepositReceipt(JSON.parse(saved), { chainId, payer });
  } catch { /* A previous receipt is optional when using an existing balance. */ }
}
