import { createPublicClient, decodeFunctionData, erc20Abi, fallback, http, padHex, parseUnits, type Address, type Hash, type Transaction, type TransactionReceipt } from "viem";
import { chainById, rpcUrls } from "../src/config/chains.js";
import { depositAbi } from "../src/features/onboarding/perps-deposit-abi.js";
import { PERPS_DEPOSIT_AMOUNT } from "../src/features/onboarding/perps-deposit-amount.js";
import { resolvePerpsDepositTarget } from "./perps-deposit-target.js";

export function assertPerpsDepositMatches(receipt: Pick<TransactionReceipt, "status" | "transactionHash">, transaction: Pick<Transaction, "from" | "to" | "input">, target: { rollup: Address; decimals: number }, payer: Address, hash: Hash) {
  if (receipt.status !== "success" || receipt.transactionHash.toLowerCase() !== hash.toLowerCase() || transaction.from.toLowerCase() !== payer.toLowerCase() || transaction.to?.toLowerCase() !== target.rollup.toLowerCase()) throw new Error("Deposit receipt does not match this setup.");
  const decoded = decodeFunctionData({ abi: depositAbi, data: transaction.input });
  const amount = parseUnits(PERPS_DEPOSIT_AMOUNT, target.decimals);
  if (decoded.functionName !== "depositForAccount" || decoded.args[0].toLowerCase() !== padHex(payer, { size: 32 }).toLowerCase() || (decoded.args[1] !== amount && decoded.args[1] !== parseUnits("100", target.decimals))) throw new Error("Deposit receipt does not match this setup.");
}

/** Fetch the receipt from the network; client-supplied receipt data is never trusted. */
export async function verifyPerpsDepositReceipt(chainId: number, payer: Address, hash: Hash): Promise<string> {
  const chain = chainById(chainId);
  if (!chain) throw new Error("Invalid deposit network.");
  const client = createPublicClient({ chain, transport: fallback((rpcUrls[chainId] ?? []).map(url => http(url, { timeout: 4000, retryCount: 0 })), { retryCount: 0 }) });
  const [target, rpcChainId, receipt, transaction] = await Promise.all([
    resolvePerpsDepositTarget(chainId), client.getChainId(), client.getTransactionReceipt({ hash }), client.getTransaction({ hash }),
  ]);
  if (rpcChainId !== chainId) throw new Error("The deposit network could not be verified.");
  const [symbol, decimals] = await Promise.all([
    client.readContract({ address: target.token, abi: erc20Abi, functionName: "symbol" }),
    client.readContract({ address: target.token, abi: erc20Abi, functionName: "decimals" }),
  ]);
  if (symbol !== "USDC" || decimals !== target.decimals) throw new Error("The deposit token could not be verified.");
  assertPerpsDepositMatches(receipt, transaction, target, payer, hash);
  return JSON.stringify(receipt, (_key, value: unknown) => typeof value === "bigint" ? value.toString() : value, 2);
}
