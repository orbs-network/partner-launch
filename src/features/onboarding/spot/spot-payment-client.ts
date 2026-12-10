import { isPaymentCreditId, type WalletPaymentCredit } from "../payment-credit";
import { portalFetch } from "../../../lib/telemetry/portal-fetch.js";
import { isSpotFeeQuote, type SpotFeeQuote } from "./spot-fee-quote";
import type { QueryClient } from "@tanstack/react-query";
import { safeStorage } from "../state/storage";
import { transferStorageKey } from "./spot-transfer-receipt";
import { isAddress, isHash, type Address, type Hash } from "viem";
import { withTimeout } from "@/lib/abort-signal";
import { isRecord } from "../terms-policy";

export interface SpotPayment {
  state: "checking" | "unverified" | "unpaid" | "pending" | "paid";
  id?: string;
  manualCreditId?: string;
  hash?: Hash;
  tag?: Hash | null;
  quote?: SpotFeeQuote;
  assignedPartnerId?: string;
  revertedHash?: Hash;
}

export interface StoredSpotFee {
  requested: string; assigned: string | null; recipient: Address; amount: string; firstBlock: string;
  tag: Hash | null; hash: Hash | null; requestId: string | null; verified: boolean; previousPrompt: boolean;
}
export interface WalletSpotPayments { credit?: WalletPaymentCredit; quote: SpotFeeQuote; payments: StoredSpotFee[] }

export async function readWalletSpotPayments(address: Address): Promise<WalletSpotPayments> {
  const response = await portalFetch("/api/spot-payment", { method: "POST", headers: { "Content-Type": "application/json" },
    signal: withTimeout(undefined, 30_000), body: JSON.stringify({ action: "wallet-status", address }) });
  if (!response.ok) throw new Error("Couldn’t check your existing Spot fee. Try again.");
  const data = await response.json();
  if (!isRecord(data) || !isSpotFeeQuote(data.quote) || !Array.isArray(data.payments) ||
    !data.payments.every(row => isRecord(row) && typeof row.requested === "string" && (row.assigned === null || typeof row.assigned === "string") &&
      typeof row.recipient === "string" && isAddress(row.recipient) && typeof row.amount === "string" && /^\d+$/.test(row.amount) &&
      typeof row.firstBlock === "string" && /^\d+$/.test(row.firstBlock) && (row.tag === null || typeof row.tag === "string" && isHash(row.tag)) &&
      (row.hash === null || typeof row.hash === "string" && isHash(row.hash)) && (row.requestId === null || typeof row.requestId === "string") &&
      typeof row.verified === "boolean" && typeof row.previousPrompt === "boolean")) throw new Error("Couldn’t read your Spot fee details. Try again.");
  const wallet: WalletSpotPayments = { quote: data.quote, payments: data.payments };
  if (data.credit !== undefined) {
    const credit = data.credit;
    if (!isRecord(credit) || !isPaymentCreditId(credit.id) || !(credit.requestId === null || typeof credit.requestId === "string"))
      throw new Error("Couldn’t read your Spot fee credit. Try again.");
    wallet.credit = { id: credit.id, requestId: credit.requestId };
  }
  return wallet;
}

export async function recordSpotPayment(address: Address, partnerId: string, hash: Hash, tag?: Hash | null, quote?: SpotFeeQuote) {
  const response = await portalFetch("/api/spot-payment", { method: "POST", headers: { "Content-Type": "application/json" },
    signal: withTimeout(undefined, 30_000), body: JSON.stringify({ action: "record-transfer", address, partnerId, hash, tag, quote }) });
  const result = await response.json().catch(() => null);
  if (response.status === 202 && result?.pending === true) return false;
  if (!response.ok || result?.recorded !== true) throw new Error(result?.error ?? "Couldn’t record this fee. Check the payment again.");
  return true;
}

/** Reflect the confirmed submission in this wallet's existing lookup without refetching it. */
export function rememberClaimedSpotFee(client: QueryClient, address: Address, partnerId: string,
  fee: { id: string; tag?: Hash | null; hash: Hash; quote?: SpotFeeQuote }) {
  const key = transferStorageKey(address, { tag: fee.tag ?? null, assignedPartnerId: partnerId });
  if (safeStorage.getItem(key) === fee.hash) {
    for (const suffix of ["", ":quote", ":block", ":reverted"]) safeStorage.removeItem(key + suffix);
  }
  client.setQueryData<WalletSpotPayments>(["spot-wallet-payments", address.toLowerCase()], wallet => {
    if (!wallet) return;
    const previous = wallet.payments.find(p => p.hash === fee.hash || (!p.requestId && fee.tag && p.tag === fee.tag));
    const quote = fee.quote ?? wallet.quote;
    const claimed: StoredSpotFee = { requested: partnerId, recipient: quote.recipient, amount: quote.amount,
      firstBlock: "0", ...previous, assigned: partnerId.toLowerCase(), tag: fee.tag ?? null, hash: fee.hash,
      requestId: fee.id, verified: true, previousPrompt: false };
    return { ...wallet, payments: [claimed, ...wallet.payments.filter(p => p !== previous)] };
  });
}
