import { TransactionNotFoundError, createPublicClient, decodeFunctionData, formatTransactionReceipt, erc20Abi, padHex, parseUnits, type Address, type Hash, type Transaction, type TransactionReceipt } from "viem";
import { chainById } from "../src/config/supported-chains.js";
import { depositAbi } from "../src/features/onboarding/perps-deposit-abi.js";
import { PERPS_DEPOSIT_AMOUNT } from "../src/features/onboarding/perps-deposit-amount.js";
import { serverReadTransport } from "./rpc-read.js";
import { depositTransactionDetails } from "./deposit-transaction-details.js";
import { resolvePerpsDepositTarget } from "./perps-deposit-target.js";

import { InvalidDepositTransaction, PerpsDepositPending } from "./perps-deposit-errors.js";
export { InvalidDepositTransaction, PerpsDepositPending } from "./perps-deposit-errors.js";

export function assertPerpsDepositMatches(receipt: Pick<TransactionReceipt, "status" | "transactionHash">, transaction: Pick<Transaction, "from" | "to" | "input">, target: { rollup: Address; decimals: number }, payer: Address, hash: Hash) {
  if (receipt.status !== "success" || receipt.transactionHash.toLowerCase() !== hash.toLowerCase() || transaction.from.toLowerCase() !== payer.toLowerCase() || transaction.to?.toLowerCase() !== target.rollup.toLowerCase()) throw new InvalidDepositTransaction("Deposit receipt does not match this setup.");
  let decoded;
  try { decoded = decodeFunctionData({ abi: depositAbi, data: transaction.input }); }
  catch { throw new InvalidDepositTransaction("Transaction is not a Perps deposit."); }
  const amount = parseUnits(PERPS_DEPOSIT_AMOUNT, target.decimals);
  if (decoded.functionName !== "depositForAccount" || decoded.args[0].toLowerCase() !== padHex(payer, { size: 32 }).toLowerCase() || (decoded.args[1] !== amount && decoded.args[1] !== parseUnits("100", target.decimals))) throw new InvalidDepositTransaction("Deposit receipt does not match this setup.");
  return decoded.args[1];
}

/** Fetch the receipt from the network; client-supplied receipt data is never trusted. */
export async function verifyPerpsDepositReceipt(chainId: number, payer: Address, hash: Hash) {
  const chain = chainById(chainId);
  if (!chain) throw new Error("Invalid deposit network.");
  const client = createPublicClient({ chain, transport: serverReadTransport(chain) });
  const [target, rpcChainId, transaction] = await Promise.all([
    resolvePerpsDepositTarget(chainId), client.getChainId(), client.getTransaction({ hash }).catch(error => {
      if (error instanceof TransactionNotFoundError) throw new PerpsDepositPending("Waiting for the network to find the deposit.");
      throw error;
    }),
  ]);
  if (rpcChainId !== chainId) throw new Error("The deposit network could not be verified.");
  if (transaction.from.toLowerCase() !== payer.toLowerCase() || transaction.to?.toLowerCase() !== target.rollup.toLowerCase()) throw new InvalidDepositTransaction("Transaction does not match this wallet and deposit contract.");
  if (transaction.blockNumber === null) throw new PerpsDepositPending("Waiting for the deposit to be mined.");
  const rawReceipt = await client.request({ method: "eth_getTransactionReceipt", params: [hash] });
  if (!rawReceipt) throw new PerpsDepositPending("Waiting for the deposit receipt.");
  const receipt = formatTransactionReceipt(rawReceipt);
  const canonical = await client.getBlock({ blockNumber: receipt.blockNumber });
  if (canonical.hash !== receipt.blockHash || transaction.blockHash !== receipt.blockHash || transaction.blockNumber !== receipt.blockNumber)
    throw new PerpsDepositPending("Waiting for the network to confirm the deposit block.");
  const tokenAtDeposit = { address: target.token, abi: erc20Abi, blockNumber: receipt.blockNumber };
  const [symbol, decimals] = await Promise.all([
    client.readContract({ ...tokenAtDeposit, functionName: "symbol" }),
    client.readContract({ ...tokenAtDeposit, functionName: "decimals" }),
  ]);
  if (symbol !== "USDC" || decimals !== target.decimals) throw new Error("The deposit token could not be verified.");
  const amount = assertPerpsDepositMatches(receipt, transaction, target, payer, hash);
  return { ...depositTransactionDetails(receipt, target.token, amount, target.decimals), receipt: rawReceipt };
}
