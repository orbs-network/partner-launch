import { trackOperation, type StoryFields, type StoryOperation } from "../../lib/telemetry/analytics.js";
import { depositTargetOptions, recordPaymentTarget, type DepositTarget, type RecordedDepositTarget } from "./deposit-target-query";
export { depositTargetOptions } from "./deposit-target-query";
import type { QueryClient } from "@tanstack/react-query";
import type { Config } from "wagmi";
import { getAccount, getPublicClient, switchChain, writeContract } from "wagmi/actions";
import { BaseError, InsufficientFundsError, UserRejectedRequestError, decodeFunctionData, erc20Abi, padHex, parseUnits, type Address, type Hash } from "viem";
import { clearBroadcast, markDepositPrompt, readDepositStatus, saveBroadcast } from "./perps-deposit-status";
import type { DepositReceiptSummary } from "./deposit-receipt-summary";
import { depositAbi } from "./funding";
import { PERPS_DEPOSIT_AMOUNT } from "./perps-deposit-amount";
export { PERPS_DEPOSIT_AMOUNT } from "./perps-deposit-amount";

export type DepositProgress = { approvalRequired: boolean; affiliateRequired?: boolean; tradingRequired?: boolean; depositRequired?: boolean; step: "connecting" | "checking" | "switching" | "approval-sign" | "approval-confirm" | "deposit-sign" | "deposit-confirm" | "affiliate-sign" | "affiliate-submit" | "trading-sign" | "trading-submit" };
interface DepositOptions { setupDetails?: StoryFields; config: Config; chainId: number; payer: Address; savedHash?: Hash; assertCurrent: () => void; setPhase: (value: string) => void; onProgress: (progress: DepositProgress) => void; getPreflight: () => Promise<DepositPreflight>; onTarget?: (target: DepositTarget) => void }
export interface DepositPreflight { target: RecordedDepositTarget; balance: bigint; allowance: bigint }

export class InsufficientDepositBalanceError extends Error {}

export function depositNeedsApproval(preflight: DepositPreflight): boolean {
  const amount = parseUnits(PERPS_DEPOSIT_AMOUNT, preflight.target.decimals);
  if (preflight.balance < amount) throw new InsufficientDepositBalanceError(`You need at least ${PERPS_DEPOSIT_AMOUNT} USDC on the selected network.`);
  return preflight.allowance < amount;
}

export function matchesTradingDeposit(tx: { from: Address; to: Address | null; input: `0x${string}` }, payer: Address, rollup: Address, amount: bigint): boolean {
  try {
    const decoded = decodeFunctionData({ abi: depositAbi, data: tx.input });
    return tx.from.toLowerCase() === payer.toLowerCase() && tx.to?.toLowerCase() === rollup.toLowerCase() && decoded.functionName === "depositForAccount" && decoded.args[0].toLowerCase() === padHex(payer, { size: 32 }).toLowerCase() && decoded.args[1] === amount;
  } catch { return false; }
}

export async function fetchDepositPreflight(queryClient: QueryClient, config: Config, chainId: number, payer: Address, purpose: "preview" | "payment" = "preview"): Promise<DepositPreflight> {
  const client = getPublicClient(config, { chainId });
  if (!client) throw new Error("The selected network is unavailable.");
  const [rpcChainId, target] = await Promise.all([
    client.getChainId(),
    purpose === "payment" ? recordPaymentTarget(queryClient, chainId) : queryClient.fetchQuery(depositTargetOptions(chainId)),
  ]);
  if (rpcChainId !== chainId) throw new Error("The selected network is unavailable.");
  const [symbol, decimals, balance, allowance, bytecode] = await Promise.all([
    client.readContract({ address: target.token, abi: erc20Abi, functionName: "symbol" }),
    client.readContract({ address: target.token, abi: erc20Abi, functionName: "decimals" }),
    client.readContract({ address: target.token, abi: erc20Abi, functionName: "balanceOf", args: [payer] }),
    client.readContract({ address: target.token, abi: erc20Abi, functionName: "allowance", args: [payer, target.rollup] }),
    client.getBytecode({ address: target.rollup }),
  ]);
  if (symbol !== "USDC" || decimals !== target.decimals || !bytecode || bytecode === "0x") throw new Error("This network does not currently have a verified USDC Perps deposit target.");
  return { target, balance, allowance };
}

/** Submit once, retaining the on-chain hash across refreshes and setup submission retries. */
export function depositToTradingAccount(options: DepositOptions): Promise<DepositReceiptSummary> {
  return trackOperation("trading-deposit", "deposit", {
    ...options.setupDetails, product: "perps", chainId: options.chainId, walletAddress: options.payer, amountUsdc: PERPS_DEPOSIT_AMOUNT,
  }, op => executeDeposit(options, op), receipt => ({
    transactionHash: receipt.transactionHash, amountUsdc: receipt.amountUsdc, blockNumber: receipt.blockNumber,
    gasUsed: receipt.gasUsed, paymentState: "confirmed",
  }));
}

async function executeDeposit({ config, chainId, payer, savedHash, assertCurrent, setPhase, onProgress, getPreflight, onTarget }: DepositOptions, op: StoryOperation): Promise<DepositReceiptSummary> {
  const key = `perps-deposit:${chainId}:${payer.toLowerCase()}`;
  if (!navigator.locks) throw new Error("This browser cannot safely prevent duplicate deposits. Use a browser that supports Web Locks.");
  return navigator.locks.request(key, { ifAvailable: true }, async lock => {
    if (!lock) throw new Error("A deposit for this setup is already in progress in another tab.");
    const client = getPublicClient(config, { chainId });
    if (!client) throw new Error("The selected network is unavailable.");
    const status = await readDepositStatus(chainId, payer);
    if (status.hasDeposited) throw new Error("Your deposit has already been confirmed.");
    if (status.pendingHash) throw new Error("Your deposit is awaiting confirmation.");
    if (savedHash && status.invalidHash !== savedHash) {
      const saved = await readDepositStatus(chainId, payer, savedHash);
      if (saved.hasDeposited || saved.pendingHash) throw new Error("Check the status of your existing deposit.");
    }
    assertCurrent();
    op.progress("preflight");
    const preflight = await getPreflight();
    const target = preflight.target;
    function assertCanPrompt() {
      assertCurrent();
      if (Date.now() >= target.expiresAt) throw new Error("Deposit settings expired. Retry the deposit to check them again.");
    }
    const amount = parseUnits(PERPS_DEPOSIT_AMOUNT, target.decimals);
    const accountId = padHex(payer, { size: 32 });
    const verifyReceipt = async (txHash: Hash) => {
      setPhase("Waiting for deposit confirmation…");
      let cancelled = false;
      const receipt = await client.waitForTransactionReceipt({ hash: txHash, timeout: 120_000, pollingInterval: Math.min(client.pollingInterval, 1000),
        onReplaced: ({ reason }) => { cancelled = reason === "cancelled"; } });
      if (cancelled || receipt.status !== "success") {
        clearBroadcast(chainId, payer, txHash);
        throw new Error(cancelled ? "Deposit was cancelled. Please try again." : "The deposit transaction failed. Please try again.");
      }
      if (receipt.transactionHash !== txHash) saveBroadcast(chainId, payer, receipt.transactionHash);
      const tx = await client.getTransaction({ hash: receipt.transactionHash });
      // Preserve recovery for deposits sent before the temporary amount changed.
      const currentAmount = matchesTradingDeposit(tx, payer, target.rollup, amount);
      if (!currentAmount && !matchesTradingDeposit(tx, payer, target.rollup, parseUnits("100", target.decimals)))
        throw new Error("The saved transaction does not match this deposit. Check your wallet before proceeding.");
      onTarget?.(target);
      return { transactionHash: receipt.transactionHash, chainId, from: payer, to: target.rollup,
        status: receipt.status, amountUsdc: currentAmount ? PERPS_DEPOSIT_AMOUNT : "100",
        blockNumber: receipt.blockNumber.toString(), gasUsed: receipt.gasUsed.toString() };
    };
    assertCurrent();
    const approvalRequired = depositNeedsApproval(preflight);
    onProgress({ approvalRequired, step: getAccount(config).chainId !== chainId ? "switching" : approvalRequired ? "approval-sign" : "deposit-sign" });
    if (getAccount(config).chainId !== chainId) { op.progress("network-switch"); setPhase("Switch network in your wallet…"); await switchChain(config, { chainId }); }
    assertCurrent();
    let allowance = preflight.allowance;
    let approvalAttempts = 0;
    while (allowance < amount) {
      if (approvalAttempts === 2) throw new Error(`The USDC allowance is still too low. Retry the deposit and approve ${PERPS_DEPOSIT_AMOUNT} USDC in your wallet.`);
      approvalAttempts++;
      onProgress({ approvalRequired, step: "approval-sign" });
      setPhase(`Approve ${PERPS_DEPOSIT_AMOUNT} USDC in your wallet…`);
      assertCanPrompt();
      op.progress("approval-sign");
      const approval = await writeContract(config, { chainId, account: payer, address: target.token, abi: erc20Abi, functionName: "approve", args: [target.rollup, amount] });
      onProgress({ approvalRequired, step: "approval-confirm" });
      op.progress("approval-broadcast", { approvalHash: approval });
      let approvalCancelled = false;
      const receipt = await client.waitForTransactionReceipt({ hash: approval, timeout: 120_000,
        onReplaced: ({ reason }) => { if (reason === "cancelled") approvalCancelled = true; } });
      if (approvalCancelled) throw new Error("USDC approval was cancelled. Please try again.");
      if (receipt.status !== "success") throw new Error("The USDC approval failed.");
      op.progress("approval-confirmed", { approvalHash: receipt.transactionHash });
      assertCurrent();
      allowance = await client.readContract({ address: target.token, abi: erc20Abi, functionName: "allowance", args: [payer, target.rollup], blockNumber: receipt.blockNumber });
    }
    onProgress({ approvalRequired, step: "deposit-sign" });
    setPhase(`Confirm the ${PERPS_DEPOSIT_AMOUNT} USDC deposit in your wallet…`);
    assertCanPrompt();
    op.progress("deposit-sign");
    markDepositPrompt(chainId, payer);
    let txHash: Hash;
    try {
      txHash = await writeContract(config, { chainId, account: payer, address: target.rollup, abi: depositAbi, functionName: "depositForAccount", args: [accountId, amount] });
    } catch (error) {
      if (error instanceof BaseError && error.walk(cause => cause instanceof UserRejectedRequestError || cause instanceof InsufficientFundsError))
        clearBroadcast(chainId, payer, "awaiting-wallet");
      throw error;
    }
    saveBroadcast(chainId, payer, txHash);
    op.progress("broadcast", { transactionHash: txHash, paymentState: "pending" });
    onProgress({ approvalRequired, step: "deposit-confirm" });
    return verifyReceipt(txHash);
  });
}
