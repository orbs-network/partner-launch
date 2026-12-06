import { createPublicClient, decodeFunctionData, erc20Abi, padHex, parseUnits, type Address, type Hash, type Transaction, type TransactionReceipt } from "viem";
import { chainById } from "../src/config/chains.js";
import { depositAbi } from "../src/features/onboarding/perps-deposit-abi.js";
import { PERPS_DEPOSIT_AMOUNT } from "../src/features/onboarding/perps-deposit-amount.js";
import { serverReadTransport } from "./rpc-read.js";
import { depositTransactionDetails } from "./deposit-transaction-details.js";
import { resolvePerpsDepositTarget } from "./perps-deposit-target.js";

export class PerpsDepositPending extends Error {}

export function assertPerpsDepositMatches(receipt: Pick<TransactionReceipt, "status" | "transactionHash">, transaction: Pick<Transaction, "from" | "to" | "input">, target: { rollup: Address; decimals: number }, payer: Address, hash: Hash) {
  if (receipt.status !== "success" || receipt.transactionHash.toLowerCase() !== hash.toLowerCase() || transaction.from.toLowerCase() !== payer.toLowerCase() || transaction.to?.toLowerCase() !== target.rollup.toLowerCase()) throw new Error("Deposit receipt does not match this setup.");
  const decoded = decodeFunctionData({ abi: depositAbi, data: transaction.input });
  const amount = parseUnits(PERPS_DEPOSIT_AMOUNT, target.decimals);
  if (decoded.functionName !== "depositForAccount" || decoded.args[0].toLowerCase() !== padHex(payer, { size: 32 }).toLowerCase() || (decoded.args[1] !== amount && decoded.args[1] !== parseUnits("100", target.decimals))) throw new Error("Deposit receipt does not match this setup.");
  return decoded.args[1];
}

/** Fetch the receipt from the network; client-supplied receipt data is never trusted. */
export async function verifyPerpsDepositReceipt(chainId: number, payer: Address, hash: Hash) {
  const chain = chainById(chainId);
  if (!chain) throw new Error("Invalid deposit network.");
  const client = createPublicClient({ chain, transport: serverReadTransport(chain) });
  const [target, rpcChainId, transaction] = await Promise.all([
    resolvePerpsDepositTarget(chainId), client.getChainId(), client.getTransaction({ hash }),
  ]);
  if (rpcChainId !== chainId) throw new Error("The deposit network could not be verified.");
  if (transaction.blockNumber === null && transaction.from.toLowerCase() === payer.toLowerCase()) throw new PerpsDepositPending("Waiting for the deposit to be mined.");
  const receipt = await client.getTransactionReceipt({ hash });
  const amount = assertPerpsDepositMatches(receipt, transaction, target, payer, hash);
  const [symbol, decimals, finalized, canonical] = await Promise.all([
    client.readContract({ address: target.token, abi: erc20Abi, functionName: "symbol" }),
    client.readContract({ address: target.token, abi: erc20Abi, functionName: "decimals" }),
    client.getBlock({ blockTag: "finalized" }),
    client.getBlock({ blockNumber: receipt.blockNumber }),
  ]);
  if (symbol !== "USDC" || decimals !== target.decimals) throw new Error("The deposit token could not be verified.");
  if (canonical.hash !== receipt.blockHash) throw new Error("The deposit block could not be verified.");
  if (finalized.number < receipt.blockNumber) throw new PerpsDepositPending("Waiting for deposit finality.");
  return depositTransactionDetails(receipt, target.token, amount, target.decimals);
}
