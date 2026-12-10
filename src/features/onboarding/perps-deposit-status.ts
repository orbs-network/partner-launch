import { isPaymentCreditId } from "./payment-credit.js";
import { portalFetch } from "../../lib/telemetry/portal-fetch.js";
import { readPerpsLookup } from "./perps-lookup.js";
import { isHash, type Address, type Hash } from "viem";
import { withTimeout } from "../../lib/abort-signal.js";

export interface DepositStatus {
  hasDeposited: boolean;
  manualCreditId?: string;
  verifiedHash?: Hash;
  pendingHash?: Hash;
  invalidHash?: Hash;
}

export async function readDepositStatus(chainId: number, payer: Address, signal?: AbortSignal): Promise<DepositStatus> {
  const params = new URLSearchParams({ chainId: String(chainId), address: payer });
  const url = `/api/perps-deposits?${params}`;
  const value = await readPerpsLookup(url, "Couldn’t check your deposit. Try again.", signal);
  if (!value || typeof value !== "object" || !("hasDeposited" in value) || typeof value.hasDeposited !== "boolean") throw new Error("Couldn’t check your deposit. Try again.");
  if (value.hasDeposited) {
    const verifiedHash = "verifiedHash" in value && typeof value.verifiedHash === "string" && isHash(value.verifiedHash) ? value.verifiedHash : undefined;
    return { hasDeposited: true, verifiedHash };
  }
  const credit = "manualCreditId" in value && isPaymentCreditId(value.manualCreditId) ? value.manualCreditId : undefined;
  return { hasDeposited: false, ...(credit ? { manualCreditId: credit } : {}) };
}

export async function verifyDepositStatus(chainId: number, payer: Address, hash: Hash, signal?: AbortSignal): Promise<DepositStatus> {
  const url = `/api/perps-deposits?chainId=${chainId}&address=${payer}`;
  const receipt = await portalFetch(`${url}&hash=${hash}`, { method: "POST", signal: withTimeout(signal) });
  const result = await receipt.json().catch(() => null);
  if (receipt.status === 202 && result?.pending === true) return { hasDeposited: false, pendingHash: hash };
  if (receipt.status === 422) {
    return { hasDeposited: false, invalidHash: hash };
  }
  if (!receipt.ok || result?.recorded !== true) throw new Error(result?.error ?? "Couldn’t verify your deposit. Try again.");
  return { hasDeposited: true, verifiedHash: hash };
}
