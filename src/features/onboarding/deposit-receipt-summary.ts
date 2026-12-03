import { isAddress, type Address, type Hash } from "viem";
import { isRecord } from "./terms-policy.js";

export interface DepositReference {
  hash: Hash;
  payer: Address;
  chainId: number;
}

export interface DepositReceiptSummary {
  transactionHash: Hash;
  chainId: number;
  from: Address;
  to: Address;
  amountUsdc: string;
  blockNumber: string;
  gasUsed: string;
  status: "success";
}

/** Receipts are optional display data. Select public fields and bind them to this deposit. */
export function readDepositReceipt(value: unknown, deposit: Omit<DepositReference, "hash"> & { hash?: Hash }): DepositReceiptSummary | undefined {
  if (!isRecord(value) || value.chainId !== deposit.chainId || typeof value.transactionHash !== "string" ||
      !/^0x[0-9a-f]{64}$/i.test(value.transactionHash) || (deposit.hash && value.transactionHash.toLowerCase() !== deposit.hash.toLowerCase()) ||
      typeof value.from !== "string" || value.from.toLowerCase() !== deposit.payer.toLowerCase() ||
      typeof value.to !== "string" || !isAddress(value.to) || value.status !== "success" ||
      typeof value.amountUsdc !== "string" || !/^(?:0|[1-9]\d{0,17})(?:\.\d{1,18})?$/.test(value.amountUsdc) ||
      typeof value.blockNumber !== "string" || !/^\d{1,20}$/.test(value.blockNumber) ||
      typeof value.gasUsed !== "string" || !/^\d{1,20}$/.test(value.gasUsed)) return undefined;
  return { chainId: deposit.chainId, transactionHash: deposit.hash ?? value.transactionHash as Hash, from: deposit.payer, to: value.to,
    status: "success", amountUsdc: value.amountUsdc, blockNumber: value.blockNumber, gasUsed: value.gasUsed };
}
