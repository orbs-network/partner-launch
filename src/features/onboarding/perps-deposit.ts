import { withTimeout } from "../../lib/abort-signal.js";
import { queryOptions, type QueryClient } from "@tanstack/react-query";
import type { Config } from "wagmi";
import { getAccount, getPublicClient, switchChain, writeContract } from "wagmi/actions";
import { BaseError, ChainMismatchError, EstimateGasExecutionError, InsufficientFundsError, UserRejectedRequestError, decodeFunctionData, erc20Abi, getAddress, isAddress, padHex, parseUnits, type Address, type Hash } from "viem";
import type { DepositReceiptSummary } from "./deposit-receipt-summary";
import { depositAbi } from "./funding";
import { PERPS_DEPOSIT_AMOUNT } from "./perps-deposit-amount";
export { PERPS_DEPOSIT_AMOUNT } from "./perps-deposit-amount";

interface Target { chainId: number; rollup: Address; token: Address; decimals: number }
export type DepositProgress = { approvalRequired: boolean; affiliateRequired?: boolean; tradingRequired?: boolean; depositRequired?: boolean; step: "connecting" | "checking" | "switching" | "approval-sign" | "approval-confirm" | "deposit-sign" | "deposit-confirm" | "affiliate-sign" | "affiliate-submit" | "trading-sign" | "trading-submit" };
interface DepositOptions { queryClient: QueryClient; config: Config; chainId: number; payer: Address; scope: string; assertCurrent: () => void; setPhase: (value: string) => void; onProgress: (progress: DepositProgress) => void; getPreflight: () => Promise<DepositPreflight>; onTarget?: (target: Target) => void }
export interface DepositPreflight { target: Target; balance: bigint; allowance: bigint }

export class InsufficientDepositBalanceError extends Error {}

function depositKey(chainId: number, payer: Address, scope: string) {
  return `perps-setup-deposit-v1:${chainId}:${payer.toLowerCase()}:${scope}`;
}

/** A submitted or uncertain transaction must be recovered before skipping a deposit. */
export function hasDepositRecovery(chainId: number, payer: Address, scope: string): boolean {
  try { return !!localStorage.getItem(depositKey(chainId, payer, scope)); }
  catch { throw new Error("Deposit recovery storage is unavailable. Enable browser storage and try again."); }
}

export function recoveryTransactionHash(chainId: number, payer: Address, scope: string): Hash | undefined {
  const value = localStorage.getItem(depositKey(chainId, payer, scope));
  return value && /^0x[0-9a-f]{64}$/i.test(value) ? value as Hash : undefined;
}

/** Do not bypass a submitted or uncertain deposit, including legacy recovery keys. */
export function canUseExistingPerpsBalance(draft: { perpsDepositScope?: string; partnerName: string; perpsDeposit?: { chainId: number; payer: Address } }, chainId: number, payer: Address): boolean {
  if (draft.perpsDeposit?.chainId === chainId && draft.perpsDeposit.payer.toLowerCase() === payer.toLowerCase()) return false;
  const scope = draft.perpsDepositScope ?? draft.partnerName;
  return !scope || !hasDepositRecovery(chainId, payer, scope);
}

export function hasExactDepositRecovery(chainId: number, payer: Address, scope: string, hash: Hash): boolean {
  try { return localStorage.getItem(depositKey(chainId, payer, scope))?.toLowerCase() === hash.toLowerCase(); }
  catch { throw new Error("Deposit recovery storage is unavailable. Enable browser storage and try again."); }
}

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

export function depositTargetOptions(chainId: number) {
  return queryOptions({
    queryKey: ["perps-deposit-target", chainId] as const,
    queryFn: () => targetFor(chainId),
    staleTime: "static",
    gcTime: Infinity,
    retry: 1,
  });
}

async function targetFor(chainId: number): Promise<Target> {
  const response = await fetch(`/api/perps-deposit-target?chainId=${chainId}`, { cache: "no-store", signal: withTimeout() });
  if (!response.ok) throw new Error("Perps deposit configuration is unavailable for this network.");
  const value: unknown = await response.json();
  if (!value || typeof value !== "object" || !("chainId" in value) || value.chainId !== chainId || !("rollup" in value) || typeof value.rollup !== "string" || !isAddress(value.rollup) || !("token" in value) || typeof value.token !== "string" || !isAddress(value.token) || !("decimals" in value) || typeof value.decimals !== "number" || !Number.isInteger(value.decimals) || value.decimals < 0 || value.decimals > 18) throw new Error("Invalid Perps deposit configuration.");
  return { chainId, rollup: getAddress(value.rollup), token: getAddress(value.token), decimals: value.decimals };
}

export async function fetchDepositPreflight(queryClient: QueryClient, config: Config, chainId: number, payer: Address): Promise<DepositPreflight> {
  const client = getPublicClient(config, { chainId });
  if (!client) throw new Error("The selected network is unavailable.");
  const [rpcChainId, target] = await Promise.all([
    client.getChainId(),
    queryClient.ensureQueryData(depositTargetOptions(chainId)),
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
export async function depositToTradingAccount({ queryClient, config, chainId, payer, scope, assertCurrent, setPhase, onProgress, getPreflight, onTarget }: DepositOptions): Promise<DepositReceiptSummary> {
  const key = depositKey(chainId, payer, scope);
  if (!navigator.locks) throw new Error("This browser cannot safely prevent duplicate deposits. Use a browser that supports Web Locks.");
  return navigator.locks.request(key, { ifAvailable: true }, async lock => {
    if (!lock) throw new Error("A deposit for this setup is already in progress in another tab.");
    const client = getPublicClient(config, { chainId });
    if (!client) throw new Error("The selected network is unavailable.");
    // Fail before opening the wallet if recovery storage is unavailable.
    let hash: Hash | undefined;
    try {
      const saved = localStorage.getItem(key);
      if (saved === "submitting") throw new Error("A deposit may have been submitted. Check your wallet transaction history before trying again.");
      if (saved && !/^0x[0-9a-f]{64}$/i.test(saved)) throw new Error("Invalid saved transaction");
      hash = saved as Hash | undefined;
      if (!saved) { localStorage.setItem(key, ""); localStorage.removeItem(key); }
    } catch (error) { if (error instanceof Error && error.message.startsWith("A deposit may")) throw error; throw new Error("Deposit recovery storage is unavailable. Enable browser storage and try again."); }
    // Preflight verifies the network for new deposits; recovery has no preflight.
    if (hash && await client.getChainId() !== chainId) throw new Error("The RPC is connected to the wrong network.");
    const preflight = hash ? undefined : await getPreflight();
    const target = preflight?.target ?? await queryClient.ensureQueryData(depositTargetOptions(chainId));
    const amount = parseUnits(PERPS_DEPOSIT_AMOUNT, target.decimals);
    const accountId = padHex(payer, { size: 32 });
    const verifyReceipt = async (txHash: Hash) => {
      setPhase("Waiting for deposit confirmation…");
      const receipt = await client.waitForTransactionReceipt({ hash: txHash, timeout: 120_000,
        onReplaced: ({ reason, transactionReceipt }) => { if (reason === "cancelled") localStorage.removeItem(key); else localStorage.setItem(key, transactionReceipt.transactionHash); } });
      if (!localStorage.getItem(key)) throw new Error("Deposit was cancelled. Please try again.");
      if (receipt.status !== "success") { localStorage.removeItem(key); throw new Error("The deposit transaction failed. Please try again."); }
      const tx = await client.getTransaction({ hash: receipt.transactionHash });
      // Preserve recovery for deposits sent before the temporary amount changed.
      const currentAmount = matchesTradingDeposit(tx, payer, target.rollup, amount);
      if (!currentAmount && !matchesTradingDeposit(tx, payer, target.rollup, parseUnits("100", target.decimals)))
        throw new Error("The saved transaction does not match this deposit. Check your wallet before proceeding.");
      localStorage.setItem(key, receipt.transactionHash);
      onTarget?.(target);
      return { transactionHash: receipt.transactionHash, chainId, from: payer, to: target.rollup,
        status: receipt.status, amountUsdc: currentAmount ? PERPS_DEPOSIT_AMOUNT : "100",
        blockNumber: receipt.blockNumber.toString(), gasUsed: receipt.gasUsed.toString() };
    };
    if (hash) { onProgress({ approvalRequired: false, step: "deposit-confirm" }); return verifyReceipt(hash); }
    assertCurrent();
    if (!preflight) throw new Error("Deposit balance is unavailable.");
    assertCurrent();
    const approvalRequired = depositNeedsApproval(preflight);
    onProgress({ approvalRequired, step: getAccount(config).chainId !== chainId ? "switching" : approvalRequired ? "approval-sign" : "deposit-sign" });
    if (getAccount(config).chainId !== chainId) { setPhase("Switch network in your wallet…"); await switchChain(config, { chainId }); }
    assertCurrent();
    let allowance = preflight.allowance;
    let approvalAttempts = 0;
    while (allowance < amount) {
      if (approvalAttempts === 2) throw new Error(`The USDC allowance is still too low. Retry the deposit and approve ${PERPS_DEPOSIT_AMOUNT} USDC in your wallet.`);
      assertCurrent();
      approvalAttempts++;
      onProgress({ approvalRequired, step: "approval-sign" });
      setPhase(`Approve ${PERPS_DEPOSIT_AMOUNT} USDC in your wallet…`);
      const approval = await writeContract(config, { chainId, account: payer, address: target.token, abi: erc20Abi, functionName: "approve", args: [target.rollup, amount] });
      onProgress({ approvalRequired, step: "approval-confirm" });
      let approvalCancelled = false;
      const receipt = await client.waitForTransactionReceipt({ hash: approval, timeout: 120_000,
        onReplaced: ({ reason }) => { if (reason === "cancelled") approvalCancelled = true; } });
      if (approvalCancelled) throw new Error("USDC approval was cancelled. Please try again.");
      if (receipt.status !== "success") throw new Error("The USDC approval failed.");
      assertCurrent();
      allowance = await client.readContract({ address: target.token, abi: erc20Abi, functionName: "allowance", args: [payer, target.rollup], blockNumber: receipt.blockNumber });
    }
    assertCurrent();
    onProgress({ approvalRequired, step: "deposit-sign" });
    setPhase(`Confirm the ${PERPS_DEPOSIT_AMOUNT} USDC deposit in your wallet…`);
    localStorage.setItem(key, "submitting");
    let txHash: Hash;
    try {
      txHash = await writeContract(config, { chainId, account: payer, address: target.rollup, abi: depositAbi, functionName: "depositForAccount", args: [accountId, amount] });
    } catch (error) {
      const preBroadcast = (cause: unknown) => cause instanceof UserRejectedRequestError || cause instanceof ChainMismatchError || cause instanceof EstimateGasExecutionError || cause instanceof InsufficientFundsError || (cause instanceof Error && cause.name === "ConnectorChainMismatchError");
      if (preBroadcast(error) || error instanceof BaseError && error.walk(preBroadcast)) localStorage.removeItem(key);
      throw error;
    }
    try { localStorage.setItem(key, txHash); } catch { throw new Error(`Deposit sent (${txHash}), but recovery storage failed. Check this transaction before retrying.`); }
    onProgress({ approvalRequired, step: "deposit-confirm" });
    return verifyReceipt(txHash);
  });
}
