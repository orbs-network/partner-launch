import type { Config } from "wagmi";
import { getAccount, getPublicClient, switchChain, writeContract } from "wagmi/actions";
import { BaseError, UserRejectedRequestError, decodeFunctionData, erc20Abi, getAddress, isAddress, padHex, parseUnits, type Address, type Hash } from "viem";
import { depositAbi } from "./funding";
import { PERPS_DEPOSIT_AMOUNT } from "./perps-deposit-amount";
export { PERPS_DEPOSIT_AMOUNT } from "./perps-deposit-amount";

interface Target { chainId: number; rollup: Address; token: Address; decimals: number }
export type DepositProgress = { approvalRequired: boolean; step: "checking" | "switching" | "approval-sign" | "approval-confirm" | "deposit-sign" | "deposit-confirm" };
interface DepositOptions { config: Config; chainId: number; payer: Address; scope: string; assertCurrent: () => void; setPhase: (value: string) => void; onProgress: (progress: DepositProgress) => void; getPreflight: () => Promise<DepositPreflight> }
export interface DepositPreflight { target: Target; balance: bigint; allowance: bigint }

export class InsufficientDepositBalanceError extends Error {}

export function depositNeedsApproval(preflight: DepositPreflight): boolean {
  const amount = parseUnits(PERPS_DEPOSIT_AMOUNT, preflight.target.decimals);
  if (preflight.balance < amount) throw new InsufficientDepositBalanceError("You need at least 100 USDC on the selected network.");
  return preflight.allowance < amount;
}

export function matchesTradingDeposit(tx: { from: Address; to: Address | null; input: `0x${string}` }, payer: Address, rollup: Address, amount: bigint): boolean {
  try {
    const decoded = decodeFunctionData({ abi: depositAbi, data: tx.input });
    return tx.from.toLowerCase() === payer.toLowerCase() && tx.to?.toLowerCase() === rollup.toLowerCase() && decoded.functionName === "depositForAccount" && decoded.args[0].toLowerCase() === padHex(payer, { size: 32 }).toLowerCase() && decoded.args[1] === amount;
  } catch { return false; }
}

async function targetFor(chainId: number): Promise<Target> {
  const response = await fetch(`/api/perps-deposit-target?chainId=${chainId}`, { cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error("Perps deposit configuration is unavailable for this network.");
  const value: unknown = await response.json();
  if (!value || typeof value !== "object" || !("chainId" in value) || value.chainId !== chainId || !("rollup" in value) || typeof value.rollup !== "string" || !isAddress(value.rollup) || !("token" in value) || typeof value.token !== "string" || !isAddress(value.token) || !("decimals" in value) || typeof value.decimals !== "number" || !Number.isInteger(value.decimals) || value.decimals < 0 || value.decimals > 18) throw new Error("Invalid Perps deposit configuration.");
  return { chainId, rollup: getAddress(value.rollup), token: getAddress(value.token), decimals: value.decimals };
}

export async function fetchDepositPreflight(config: Config, chainId: number, payer: Address): Promise<DepositPreflight> {
  const client = getPublicClient(config, { chainId });
  if (!client || await client.getChainId() !== chainId) throw new Error("The selected network is unavailable.");
  const target = await targetFor(chainId);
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
export async function depositToTradingAccount({ config, chainId, payer, scope, assertCurrent, setPhase, onProgress, getPreflight }: DepositOptions): Promise<Hash> {
  const key = `perps-setup-deposit-v1:${chainId}:${payer.toLowerCase()}:${scope}`;
  if (!navigator.locks) throw new Error("This browser cannot safely prevent duplicate deposits. Use a browser that supports Web Locks.");
  return navigator.locks.request(key, { ifAvailable: true }, async lock => {
    if (!lock) throw new Error("A deposit for this setup is already in progress in another tab.");
    const client = getPublicClient(config, { chainId });
    if (!client) throw new Error("The selected network is unavailable.");
    if (await client.getChainId() !== chainId) throw new Error("The RPC is connected to the wrong network.");
    // Fail before opening the wallet if recovery storage is unavailable.
    let hash: Hash | undefined;
    try {
      const saved = localStorage.getItem(key);
      if (saved === "submitting") throw new Error("A deposit may have been submitted. Check your wallet transaction history before trying again.");
      if (saved && !/^0x[0-9a-f]{64}$/i.test(saved)) throw new Error("Invalid saved transaction");
      hash = saved as Hash | undefined;
      if (!saved) { localStorage.setItem(key, ""); localStorage.removeItem(key); }
    } catch (error) { if (error instanceof Error && error.message.startsWith("A deposit may")) throw error; throw new Error("Deposit recovery storage is unavailable. Enable browser storage and try again."); }
    const preflight = hash ? undefined : await getPreflight();
    const target = preflight?.target ?? await targetFor(chainId);
    const amount = parseUnits(PERPS_DEPOSIT_AMOUNT, target.decimals);
    const accountId = padHex(payer, { size: 32 });
    const verifyReceipt = async (txHash: Hash) => {
      setPhase("Waiting for deposit confirmation…");
      const receipt = await client.waitForTransactionReceipt({ hash: txHash, timeout: 120_000,
        onReplaced: ({ transactionReceipt }) => { localStorage.setItem(key, transactionReceipt.transactionHash); } });
      if (receipt.status !== "success") { localStorage.removeItem(key); throw new Error("The deposit transaction failed. Please try again."); }
      const tx = await client.getTransaction({ hash: receipt.transactionHash });
      // Preserve recovery for deposits sent before the temporary amount changed.
      if (!matchesTradingDeposit(tx, payer, target.rollup, amount) && !matchesTradingDeposit(tx, payer, target.rollup, parseUnits("100", target.decimals)))
        throw new Error("The saved transaction does not match this deposit. Check your wallet before proceeding.");
      localStorage.setItem(key, receipt.transactionHash);
      return receipt.transactionHash;
    };
    if (hash) { onProgress({ approvalRequired: false, step: "deposit-confirm" }); return verifyReceipt(hash); }
    assertCurrent();
    if (!preflight) throw new Error("Deposit balance is unavailable.");
    assertCurrent();
    const approvalRequired = depositNeedsApproval(preflight);
    onProgress({ approvalRequired, step: getAccount(config).chainId !== chainId ? "switching" : approvalRequired ? "approval-sign" : "deposit-sign" });
    if (getAccount(config).chainId !== chainId) { setPhase("Switch network in your wallet…"); await switchChain(config, { chainId }); }
    assertCurrent();
    if (approvalRequired) {
      onProgress({ approvalRequired, step: "approval-sign" });
      setPhase("Approve 100 USDC in your wallet…");
      const approval = await writeContract(config, { chainId, account: payer, address: target.token, abi: erc20Abi, functionName: "approve", args: [target.rollup, amount] });
      onProgress({ approvalRequired, step: "approval-confirm" });
      const receipt = await client.waitForTransactionReceipt({ hash: approval, timeout: 120_000 });
      if (receipt.status !== "success") throw new Error("The USDC approval failed.");
      assertCurrent();
      if (await client.readContract({ address: target.token, abi: erc20Abi, functionName: "allowance", args: [payer, target.rollup] }) < amount) throw new Error("The approved USDC allowance is insufficient.");
    }
    assertCurrent();
    const currentTarget = await targetFor(chainId);
    if (currentTarget.rollup !== target.rollup || currentTarget.token !== target.token || currentTarget.decimals !== target.decimals) throw new Error("The deposit configuration changed. Please try again.");
    assertCurrent();
    onProgress({ approvalRequired, step: "deposit-sign" });
    setPhase("Confirm the 100 USDC deposit in your wallet…");
    localStorage.setItem(key, "submitting");
    let txHash: Hash;
    try {
      txHash = await writeContract(config, { chainId, account: payer, address: target.rollup, abi: depositAbi, functionName: "depositForAccount", args: [accountId, amount] });
    } catch (error) {
      if (error instanceof UserRejectedRequestError || error instanceof BaseError && error.walk(cause => cause instanceof UserRejectedRequestError)) localStorage.removeItem(key);
      throw error;
    }
    try { localStorage.setItem(key, txHash); } catch { throw new Error(`Deposit sent (${txHash}), but recovery storage failed. Check this transaction before retrying.`); }
    onProgress({ approvalRequired, step: "deposit-confirm" });
    return verifyReceipt(txHash);
  });
}
