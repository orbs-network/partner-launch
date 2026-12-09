import { concatHex, encodeFunctionData, erc20Abi, type Address, type Hex, type Transaction } from "viem";
import { FUNDING_CHAIN_ID, FUNDING_TOKEN_ADDRESS } from "../src/config/funding.js";
import { RPC_TIMEOUT_MS } from "../src/config/rpc-timeout.js";
import { readBoundedJson } from "./bounded-json.js";
import { rpcUrl } from "./rpc-config.js";

interface TransferCall {
  from?: string; to?: string | null; input?: string; type?: string; error?: string; calls?: TransferCall[];
}

export async function matchesSpotTransferCall(tx: Transaction, payer: string, recipient: Address, amount: bigint, tag: Hex, reverted = false) {
  const transfer = encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [recipient, amount] });
  const data = concatHex([transfer, tag]).toLowerCase();
  const matches = (call: TransferCall) => call.from?.toLowerCase() === payer &&
    call.to?.toLowerCase() === FUNDING_TOKEN_ADDRESS.toLowerCase() && call.input?.toLowerCase() === data;
  if (tx.to?.toLowerCase() === FUNDING_TOKEN_ADDRESS.toLowerCase()) return matches(tx);
  // A smart wallet may execute several calls in a batch. Match the actual USDC call from the payer.
  // Trace only on the server; the browser RPC proxy exposes ordinary chain reads.
  const response = await fetch(rpcUrl(FUNDING_CHAIN_ID), {
    method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "debug_traceTransaction", params: [tx.hash, { tracer: "callTracer" }] }),
  });
  if (!response.ok) throw new Error("Deposit call verification is unavailable.");
  const trace = await readBoundedJson(response, 2_000_000) as { result?: TransferCall };
  if (!trace?.result?.type) throw new Error("Deposit call verification is unavailable.");
  function containsTransfer(call: TransferCall): boolean {
    return (reverted || !call.error) && ((call.type === "CALL" && matches(call)) || !!call.calls?.some(containsTransfer));
  }
  return containsTransfer(trace.result);
}
