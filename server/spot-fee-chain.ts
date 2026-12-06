import { createPublicClient, erc20Abi, getAddress, isAddress, parseEventLogs, parseUnits, TransactionReceiptNotFoundError, zeroAddress } from "viem";
import { depositTransactionDetails } from "./deposit-transaction-details.js";
import { serverReadTransport } from "./rpc-read.js";
import type { Hex, TransactionReceipt } from "viem";
import { arbitrum } from "viem/chains";
import { SPOT_DEPLOYMENT_FEE_AMOUNT, FUNDING_TOKEN_ADDRESS, FUNDING_TOKEN_DECIMALS } from "../src/config/funding.js";

export const feeAmount = parseUnits(SPOT_DEPLOYMENT_FEE_AMOUNT, FUNDING_TOKEN_DECIMALS);
export function feeRecipient() {
  const value = process.env.SPOT_DEPLOYMENT_FEE_RECIPIENT?.trim() || "0xa256c6eDdE61e66A113334315caC9C2C8a5ac668";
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

type ExpectedTransfer = { owner_wallet: string; recipient: string; first_block: string; amount_raw: string };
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
  const finalized = await client.getBlock({ blockTag: "finalized" });
  if (finalized.number < receipt.blockNumber) return { state: "pending" } as const;
  const canonical = await client.getBlock({ blockNumber: receipt.blockNumber });
  if (canonical.hash !== receipt.blockHash) return { state: "pending" } as const;
  if (receipt.status === "reverted" && receipt.from.toLowerCase() === expected.owner_wallet &&
      receipt.to?.toLowerCase() === FUNDING_TOKEN_ADDRESS.toLowerCase() && receipt.blockNumber >= BigInt(expected.first_block))
    return { state: "reverted" } as const;
  const index = matchingFeeLog(receipt, expected);
  return index === undefined ? { state: "invalid" } as const : {
    state: "confirmed", index,
    details: depositTransactionDetails(receipt, FUNDING_TOKEN_ADDRESS, BigInt(expected.amount_raw), FUNDING_TOKEN_DECIMALS),
  } as const;
}
