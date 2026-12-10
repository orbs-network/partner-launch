import { concatHex, encodeFunctionData, erc20Abi, getAbiItem, isHash, parseEventLogs, TransactionReceiptNotFoundError,
  type Address, type Hash, type PublicClient } from "viem";
import { FUNDING_TOKEN_ADDRESS } from "@/config/funding";
import { safeStorage } from "../state/storage";
import { isSpotFeeQuote, type SpotFeeQuote } from "./spot-fee-quote";
import type { SpotPayment } from "./spot-payment-client";

export interface SpotTransferTarget {
  id: string; quote?: SpotFeeQuote; recipient: Address; amount: bigint; tag: Hash | null; firstBlock?: bigint;
  hash?: Hash; assignedPartnerId?: string; verified: boolean; cursor: { block?: bigint }; previousPrompt: boolean; usedHashes: Set<string>;
}
export function transferStorageKey(owner: Address, target: Pick<SpotTransferTarget, "tag" | "assignedPartnerId">) {
  return `partner-portal-spot-transfer:${owner.toLowerCase()}:${target.tag ?? target.assignedPartnerId}`;
}

export function savedTransferQuote(owner: Address, tag: Hash) {
  const key = transferStorageKey(owner, { tag });
  if (!safeStorage.getItem(key)) return;
  try {
    const value: unknown = JSON.parse(safeStorage.getItem(key + ":quote") ?? "null");
    if (isSpotFeeQuote(value)) return value;
  } catch { /* An older transfer may have only a hash. */ }
}

export async function readSpotTransfer(rpc: PublicClient, owner: Address, target: SpotTransferTarget,
  legacyHash?: string | null): Promise<SpotPayment> {
  const { id, tag, assignedPartnerId, recipient, amount, cursor } = target;
  const key = transferStorageKey(owner, target);
  const saved = safeStorage.getItem(key);
  const storedHash = typeof saved === "string" && isHash(saved) ? saved : undefined;
  const reverted = safeStorage.getItem(key + ":reverted");
  const candidate = storedHash ?? (target.hash !== reverted ? target.hash : undefined) ??
    (legacyHash && legacyHash !== reverted && isHash(legacyHash) ? legacyHash : undefined);
  const hash = candidate && !target.usedHashes.has(candidate) ? candidate : undefined;
  const base = { id, tag, assignedPartnerId, quote: target.quote };
  if (target.verified && target.hash) return { ...base, state: "paid", hash: target.hash };
  const transferData = encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [recipient, amount] });
  const taggedCall = tag ? concatHex([transferData, tag]).slice(2).toLowerCase() : undefined;
  async function matchesTag(hash: Hash) {
    if (!taggedCall) return true;
    const tx = await rpc.getTransaction({ hash });
    return tx.to?.toLowerCase() === FUNDING_TOKEN_ADDRESS.toLowerCase()
      ? tx.from.toLowerCase() === owner.toLowerCase() && tx.input.slice(2).toLowerCase() === taggedCall
      : tx.input.toLowerCase().includes(taggedCall);
  }
  if (hash) {
    const receipt = await rpc.getTransactionReceipt({ hash }).catch(error => {
      if (!(error instanceof TransactionReceiptNotFoundError)) throw error;
    });
    if (receipt) {
      if (receipt.status === "reverted") {
        const finalized = await rpc.getBlock({ blockTag: "finalized" });
        if (finalized.number < receipt.blockNumber) return { ...base, state: "pending", hash };
        safeStorage.removeItem(key);
        if (hash === target.hash || hash === legacyHash) safeStorage.setItem(key + ":reverted", hash);
        return { ...base, state: "unpaid", revertedHash: hash };
      }
      const matches = parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: receipt.logs }).some(log =>
        !log.removed && log.address.toLowerCase() === FUNDING_TOKEN_ADDRESS.toLowerCase() &&
        log.args.from.toLowerCase() === owner.toLowerCase() && log.args.to.toLowerCase() === recipient.toLowerCase() && log.args.value === amount);
      if (!matches || receipt.status !== "success" ||
        (receipt.to?.toLowerCase() === FUNDING_TOKEN_ADDRESS.toLowerCase() && !await matchesTag(hash)))
        throw new Error("This transaction does not match the deployment fee for this setup. Check your wallet activity.");
      safeStorage.setItem(key, hash);
      return { ...base, state: "paid", hash };
    }
  }
  // Find a lost or replaced broadcast. Persisted attempts resume from the block before the wallet opened.
  const head = await rpc.getBlockNumber({ cacheTime: 0 });
  const marker = safeStorage.getItem(key + ":block");
  const recent = head > 4999n ? head - 4999n : 0n;
  const start = target.firstBlock ?? (typeof marker === "string" && /^\d+$/.test(marker) ? BigInt(marker) : recent);
  const from = cursor.block ?? start;
  const to = from + 4999n < head ? from + 4999n : head;
  if (from <= to && tag) {
    const logs = await rpc.getLogs({ address: FUNDING_TOKEN_ADDRESS, event: getAbiItem({ abi: erc20Abi, name: "Transfer" }),
      args: { from: owner, to: recipient }, fromBlock: from, toBlock: to, strict: true });
    for (const log of logs) {
      if (!log.removed && log.args.value === amount && !target.usedHashes.has(log.transactionHash) && await matchesTag(log.transactionHash)) {
        safeStorage.setItem(key, log.transactionHash);
        return { ...base, state: "paid", hash: log.transactionHash };
      }
    }
    cursor.block = to < head ? to + 1n : head > start + 8n ? head - 8n : start;
  }
  if (hash || saved === "prompt" || (target.previousPrompt && !reverted)) return { ...base, state: "pending", hash: hash || undefined };
  if (tag && to < head) return { ...base, state: "checking" };
  return { ...base, state: "unpaid" };
}
