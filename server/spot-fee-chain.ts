import { createPublicClient, erc20Abi, getAbiItem, getAddress, isAddress, parseEventLogs, parseUnits, TransactionReceiptNotFoundError, zeroAddress } from "viem";
import { matchesSpotTransferCall } from "./spot-transfer-call.js";
import { depositTransactionDetails } from "./deposit-transaction-details.js";
import { serverReadTransport } from "./rpc-read.js";
import type { Address, Hex, TransactionReceipt } from "viem";
import { arbitrum } from "viem/chains";
import { SPOT_DEPLOYMENT_FEE_AMOUNT, FUNDING_TOKEN_ADDRESS, FUNDING_TOKEN_DECIMALS } from "../src/config/funding.js";

export const feeAmount = parseUnits(SPOT_DEPLOYMENT_FEE_AMOUNT, FUNDING_TOKEN_DECIMALS);
export function feeRecipient() {
  const value = process.env.SPOT_DEPLOYMENT_FEE_RECIPIENT?.trim() ?? "0x4E9e2E49ae70B16b6b4EaDc80a25090cE104a1E1";
  if (!value || !isAddress(value) || getAddress(value) === zeroAddress || getAddress(value) === getAddress(FUNDING_TOKEN_ADDRESS))
    throw new Error("Spot deployment fee collection is not configured.");
  return getAddress(value);
}

function rpc() {
  return createPublicClient({ chain: arbitrum, transport: serverReadTransport(arbitrum) });
}

export async function nextFeeBlock() {
  const client = rpc();
  if (await client.getChainId() !== arbitrum.id) throw new Error("Incorrect payment network.");
  return (await client.getBlockNumber()) + 1n;
}

type ExpectedTransfer = { owner_wallet: string; recipient: string; first_block: string; amount_raw: string; attempt_tag?: Hex | null };

/** Search one bounded page for a broadcast whose wallet hash was lost or replaced. */
export async function locateSpotTransfer(expected: ExpectedTransfer, cursor?: string) {
  if (!expected.attempt_tag) return {};
  const client = rpc();
  const head = await client.getBlockNumber();
  const first = BigInt(expected.first_block);
  const [block, index] = cursor?.split(":") ?? [];
  const from = block && BigInt(block) > first ? BigInt(block) : first;
  if (from > head) return {};
  const to = from + 2_000n < head ? from + 2_000n : head;
  const logs = await client.getLogs({ address: FUNDING_TOKEN_ADDRESS, event: getAbiItem({ abi: erc20Abi, name: "Transfer" }),
    args: { from: expected.owner_wallet as Address, to: expected.recipient as Address }, fromBlock: from, toBlock: to, strict: true });
  const candidate = logs.find(log => !log.removed && log.args.value === BigInt(expected.amount_raw) &&
    (index === undefined || log.blockNumber > from || log.logIndex > Number(index)));
  if (candidate) {
    const tx = await client.getTransaction({ hash: candidate.transactionHash });
    if (tx.blockHash === candidate.blockHash && await matchesSpotTransferCall(tx, expected.owner_wallet, expected.recipient as Address, BigInt(expected.amount_raw), expected.attempt_tag))
      return { hash: candidate.transactionHash };
    return { nextCursor: `${candidate.blockNumber}:${candidate.logIndex}` };
  }
  // Recheck the recent tip for reorganizations while catching up from older windows.
  return { nextCursor: (to < head ? to + 1n : head > first + 8n ? head - 8n : first).toString() };
}
export function matchingFeeLog(receipt: TransactionReceipt, expected: ExpectedTransfer) {
  if (receipt.status !== "success" || receipt.blockNumber < BigInt(expected.first_block)) return;
  const logs = parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: receipt.logs });
  return logs.find(log => !log.removed && log.address.toLowerCase() === FUNDING_TOKEN_ADDRESS.toLowerCase() &&
    log.args.from.toLowerCase() === expected.owner_wallet && log.args.to.toLowerCase() === expected.recipient &&
    log.args.from.toLowerCase() !== log.args.to.toLowerCase() && log.args.value === BigInt(expected.amount_raw))?.logIndex;
}

export async function verifyFee(hash: Hex, expected: ExpectedTransfer) {
  const client = rpc();
  if (await client.getChainId() !== arbitrum.id) throw new Error("Incorrect payment network.");
  let receipt;
  try { receipt = await client.getTransactionReceipt({ hash }); }
  catch (error) { if (error instanceof TransactionReceiptNotFoundError) return { state: "pending" } as const; throw error; }
  const canonical = await client.getBlock({ blockNumber: receipt.blockNumber });
  if (canonical.hash !== receipt.blockHash) return { state: "pending" } as const;
  // A mismatched or historical hash needs finality before discarding it.
  async function finalizedFailure(state: "invalid" | "reverted") {
    const finalized = await client.getBlock({ blockTag: "finalized" });
    return finalized.number >= canonical.number ? { state } : { state: "pending" } as const;
  }
  if (receipt.status === "reverted") {
    if (receipt.blockNumber < BigInt(expected.first_block)) return finalizedFailure("invalid");
    if (expected.attempt_tag) {
      const tx = await client.getTransaction({ hash });
      if (tx.blockHash !== receipt.blockHash) return { state: "pending" } as const;
      const matched = await matchesSpotTransferCall(tx, expected.owner_wallet, expected.recipient as Address,
        BigInt(expected.amount_raw), expected.attempt_tag, true);
      return finalizedFailure(matched ? "reverted" : "invalid");
    }
    const direct = receipt.from.toLowerCase() === expected.owner_wallet && receipt.to?.toLowerCase() === FUNDING_TOKEN_ADDRESS.toLowerCase();
    return finalizedFailure(direct ? "reverted" : "invalid");
  }
  const index = matchingFeeLog(receipt, expected);
  if (index === undefined) return finalizedFailure("invalid");
  if (expected.attempt_tag) {
    const tx = await client.getTransaction({ hash });
    if (tx.blockHash !== receipt.blockHash) return { state: "pending" } as const;
    if (!await matchesSpotTransferCall(tx, expected.owner_wallet,
      expected.recipient as Address, BigInt(expected.amount_raw), expected.attempt_tag))
      return finalizedFailure("invalid");
  }
  return {
    state: "confirmed", index,
    details: depositTransactionDetails(receipt, FUNDING_TOKEN_ADDRESS, BigInt(expected.amount_raw), FUNDING_TOKEN_DECIMALS),
  } as const;
}
