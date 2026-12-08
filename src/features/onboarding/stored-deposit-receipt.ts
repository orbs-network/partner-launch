import { isHash, type Address } from "viem";
import { readDepositReceipt } from "./deposit-receipt-summary";

// Read-only compatibility for deposits submitted before database recovery.
export function legacyDeposit(chainId: number, payer: Address, scope: string) {
  try {
    const wallet = payer.toLowerCase();
    const key = `perps-setup-deposit-v1:${chainId}:${wallet}:${scope}`;
    const value = localStorage.getItem(key);
    if (value) return { hash: isHash(value) ? value : null };
    const receipt = localStorage.getItem(`perps-reported-receipt-v1:${chainId}:${wallet}`);
    const hash = receipt && readDepositReceipt(JSON.parse(receipt), { chainId, payer })?.transactionHash;
    if (hash) return { hash };
  } catch { /* Database recovery also works when legacy storage is unavailable. */ }
  return null;
}

export function clearLegacyDeposit(chainId: number, payer: Address, scope: string) {
  try {
    const wallet = payer.toLowerCase();
    localStorage.removeItem(`perps-setup-deposit-v1:${chainId}:${wallet}:${scope}`);
    localStorage.removeItem(`perps-reported-receipt-v1:${chainId}:${wallet}`);
  } catch { /* Cleanup is best effort after the database confirms funding. */ }
}
