import type { Address, TransactionReceipt } from "viem";

/** Values come from a verified receipt and the transfer or call matched on chain. */
export function depositTransactionDetails(receipt: TransactionReceipt, token: Address, amountRaw: bigint, decimals: number) {
  return {
    transactionHash: receipt.transactionHash.toLowerCase(),
    from: receipt.from.toLowerCase(),
    to: receipt.to?.toLowerCase() ?? null,
    token: token.toLowerCase(),
    amountRaw: amountRaw.toString(),
    decimals,
    blockNumber: receipt.blockNumber.toString(),
    blockHash: receipt.blockHash.toLowerCase(),
    gasUsed: receipt.gasUsed.toString(),
    status: receipt.status,
  };
}
