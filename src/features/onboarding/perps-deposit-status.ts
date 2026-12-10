import { trackDepositStatus } from "../../lib/telemetry/deposit-status.js";
import { portalFetch } from "../../lib/telemetry/portal-fetch.js";
import { readPerpsLookup } from "./perps-lookup.js";
import { isHash, type Address, type Hash } from "viem";
import { withTimeout } from "../../lib/abort-signal.js";

function broadcastKey(chainId: number, payer: Address) {
  return `perps-broadcast-deposit-v1:${chainId}:${payer.toLowerCase()}`;
}

export class DepositHashMissingError extends Error {}

const awaitingHash = "awaiting-wallet";
export function markDepositPrompt(chainId: number, payer: Address) {
  try { localStorage.setItem(broadcastKey(chainId, payer), awaitingHash); }
  catch { throw new Error("Enable browser storage before opening the deposit prompt."); }
}

export function saveBroadcast(chainId: number, payer: Address, hash: Hash) {
  try { localStorage.setItem(broadcastKey(chainId, payer), hash); }
  catch { throw new Error(`Deposit sent (${hash}). Save this transaction hash to verify it before depositing again.`); }
}

export function clearBroadcast(chainId: number, payer: Address, hash: Hash | typeof awaitingHash) {
  const key = broadcastKey(chainId, payer);
  try { if (localStorage.getItem(key) === hash) localStorage.removeItem(key); }
  catch { /* A confirmed result remains valid when browser storage is unavailable. */ }
}

interface DepositStatus {
  hasDeposited: boolean;
  verifiedHash?: Hash;
  pendingHash?: Hash;
  invalidHash?: Hash;
}

export async function readDepositStatus(chainId: number, payer: Address, savedHash?: Hash, signal?: AbortSignal): Promise<DepositStatus> {
  const status = await lookupDepositStatus(chainId, payer, savedHash, signal);
  trackDepositStatus({ product: "perps", chainId, walletAddress: payer,
    paymentState: status.hasDeposited ? "confirmed" : status.invalidHash ? "invalid" : status.pendingHash ? "pending" : "unpaid",
    transactionHash: status.verifiedHash ?? status.invalidHash ?? status.pendingHash,
  });
  return status;
}

async function lookupDepositStatus(chainId: number, payer: Address, savedHash?: Hash, signal?: AbortSignal): Promise<DepositStatus> {
  const params = new URLSearchParams({ chainId: String(chainId), address: payer });
  const url = `/api/perps-deposits?${params}`;
  const value = await readPerpsLookup(savedHash ? `${url}&hash=${savedHash}` : url, "Couldn’t check your deposit. Try again.", signal);
  if (!value || typeof value !== "object" || !("hasDeposited" in value) || typeof value.hasDeposited !== "boolean") throw new Error("Couldn’t check your deposit. Try again.");
  if (value.hasDeposited) {
    // Funding is already durable even if this browser disallows storage.
    if (savedHash) clearBroadcast(chainId, payer, savedHash);
    else { try { localStorage.removeItem(broadcastKey(chainId, payer)); } catch { /* Nothing to recover. */ } }
    return { hasDeposited: true, verifiedHash: "verifiedHash" in value && typeof value.verifiedHash === "string" && isHash(value.verifiedHash) ? value.verifiedHash : undefined };
  }
  let broadcast = null;
  if (!savedHash) {
    try { broadcast = localStorage.getItem(broadcastKey(chainId, payer)); }
    catch { throw new Error("Enable browser storage or supply your transaction hash to check an earlier deposit."); }
  }
  if (broadcast === awaitingHash) throw new DepositHashMissingError("Check your wallet for the earlier deposit and recover its transaction hash before paying again.");
  const hash = savedHash ?? (broadcast && isHash(broadcast) ? broadcast : undefined);
  if (!hash) return { hasDeposited: false };
  const receipt = await portalFetch(`${url}&hash=${hash}`, { method: "POST", signal: withTimeout(signal) });
  const result = await receipt.json().catch(() => null);
  if (receipt.status === 202 && result?.pending === true) return { hasDeposited: false, pendingHash: hash };
  if (receipt.status === 422) {
    clearBroadcast(chainId, payer, hash);
    return { hasDeposited: false, invalidHash: hash };
  }
  if (!receipt.ok || result?.recorded !== true) throw new Error(result?.error ?? "Couldn’t verify your deposit. Try again.");
  clearBroadcast(chainId, payer, hash);
  return { hasDeposited: true, verifiedHash: hash };
}
