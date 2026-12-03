import { readBoundedJson } from "./bounded-json.js";
import { custom, type Chain } from "viem";
import { RPC_TIMEOUT_MS } from "../src/config/rpc-timeout.js";
import { rpcUrl } from "./rpc-config.js";

const readMethods = new Set(["eth_chainId", "net_version", "eth_blockNumber", "eth_call", "eth_estimateGas", "eth_gasPrice", "eth_maxPriorityFeePerGas", "eth_feeHistory", "eth_getBalance", "eth_getCode", "eth_getTransactionCount", "eth_getLogs", "eth_getBlockByNumber", "eth_getBlockByHash", "eth_getTransactionByHash", "eth_getTransactionReceipt"]);
export const isReadRpcMethod = (method: string) => readMethods.has(method);
const checks = new Map<string, { expires: number; promise: Promise<void> }>();
const primaryTimeoutUntil = new Map<string, number>();
const PRIMARY_COOLDOWN_MS = 30_000;
const transientCodes = new Set([-32603, -32002, -32005, -32007, 429]);
const timeoutMessage = /timed?\s*out|deadline exceeded/i;
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

export class RpcRateLimitError extends Error {}

async function post(endpoint: string, body: unknown, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(endpoint, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    signal, redirect: "error", cache: "no-store",
  });
  if (response.status === 429) throw new RpcRateLimitError();
  if (response.status === 408 || response.status === 504) throw new DOMException("RPC timed out", "TimeoutError");
  if (!response.ok) throw new Error("RPC unavailable");
  return readBoundedJson(response, 2_000_000);
}

async function verifyNetwork(chainId: number, endpoint: string, signal: AbortSignal) {
  const key = `${chainId}:${endpoint}`;
  const old = checks.get(key);
  if (old && old.expires > Date.now()) return old.promise;
  const promise = post(endpoint, { jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }, signal).then(data => {
    if (!record(data) || data.id !== 1 || typeof data.result !== "string" || !/^0x[\da-f]+$/i.test(data.result) || BigInt(data.result) !== BigInt(chainId))
      throw new Error("Wrong RPC network");
  });
  checks.set(key, { expires: Date.now() + 60_000, promise });
  try { await promise; } catch (error) { if (checks.get(key)?.promise === promise) checks.delete(key); throw error; }
}

function validReplies(body: unknown, result: unknown) {
  if (Array.isArray(body) !== Array.isArray(result)) return false;
  const calls = Array.isArray(body) ? body : [body];
  const replies = Array.isArray(result) ? result : [result];
  if (replies.length !== calls.length) return false;
  const ids = new Map<unknown, number>();
  for (const call of calls) ids.set(call.id, (ids.get(call.id) ?? 0) + 1);
  return replies.every(reply => {
    if (!record(reply) || reply.jsonrpc !== "2.0" || (!("result" in reply) && !record(reply.error))) return false;
    const count = ids.get(reply.id) ?? 0;
    ids.set(reply.id, count - 1);
    return count > 0;
  });
}

async function readEndpoint(chainId: number, endpoint: string, body: unknown, signal: AbortSignal) {
  await verifyNetwork(chainId, endpoint, signal);
  const result = await post(endpoint, body, signal);
  if (!validReplies(body, result)) throw new Error("Invalid RPC response");
  return result;
}

function temporaryFailure(reply: unknown) {
  if (!record(reply) || !record(reply.error)) return false;
  const { code, message } = reply.error;
  return typeof code === "number" && (transientCodes.has(code) ||
    (code === -32000 && typeof message === "string" && (timeoutMessage.test(message) || /rate limit|temporarily unavailable|no (healthy|available) upstream/i.test(message))));
}

function timeoutReply(reply: unknown) {
  return temporaryFailure(reply) && record(reply) && record(reply.error) &&
    typeof reply.error.message === "string" && timeoutMessage.test(reply.error.message);
}

/** Only read calls can be replayed. Check each endpoint before trusting its answers. */
export async function readRpc(chain: Chain, body: unknown) {
  const calls = Array.isArray(body) ? body : [body];
  if (!calls.length || !calls.every(call => record(call) && typeof call.method === "string" && isReadRpcMethod(call.method)))
    throw new Error("Unsupported RPC request");
  const primary = rpcUrl(chain.id);
  const backup = chain.rpcUrls.default.http[0];
  const preferBackup = (primaryTimeoutUntil.get(primary) ?? 0) > Date.now();
  const first = preferBackup ? backup : primary;
  const second = preferBackup ? primary : backup;
  const deadline = AbortSignal.timeout(RPC_TIMEOUT_MS);
  const firstDeadline = first === second ? deadline : AbortSignal.timeout(RPC_TIMEOUT_MS / 2);
  async function read(endpoint: string, request: unknown, signal: AbortSignal) {
    if (endpoint !== primary || primary === backup) return readEndpoint(chain.id, endpoint, request, signal);
    try {
      const reply = await readEndpoint(chain.id, endpoint, request, signal);
      if ((Array.isArray(reply) ? reply : [reply]).some(timeoutReply)) primaryTimeoutUntil.set(primary, Date.now() + PRIMARY_COOLDOWN_MS);
      return reply;
    } catch (error) {
      if (signal.aborted || (error instanceof Error && error.name === "TimeoutError")) primaryTimeoutUntil.set(primary, Date.now() + PRIMARY_COOLDOWN_MS);
      throw error;
    }
  }
  let result: unknown;
  try {
    result = await read(first, body, firstDeadline);
  } catch (error) {
    if (first === second) throw error;
    return read(second, body, deadline);
  }

  const replies = Array.isArray(result) ? result : [result];
  const failed = replies.filter(temporaryFailure);
  if (!failed.length || first === second) return result;
  try {
    if (!Array.isArray(body) || failed.length === replies.length) return await read(second, body, deadline);
    const ids = new Set(failed.map(reply => reply.id));
    // Duplicate IDs cannot be correlated individually.
    if (new Set(calls.map(call => call.id)).size !== calls.length) return await read(second, body, deadline);
    const retried = await read(second, calls.filter(call => ids.has(call.id)), deadline);
    if (!Array.isArray(retried)) throw new Error("Invalid RPC response");
    const replacements = new Map(retried.map(reply => [reply.id, reply]));
    return replies.map(reply => replacements.get(reply.id) ?? reply);
  } catch {
    // Keep the successful reads from the first endpoint.
    return result;
  }
}

export function serverReadTransport(chain: Chain) {
  return custom({ async request({ method, params }: { method: string; params?: unknown }) {
    const response = await readRpc(chain, { jsonrpc: "2.0", id: 1, method, params });
    if (!record(response)) throw new Error("Invalid RPC response");
    if (record(response.error)) throw Object.assign(new Error(String(response.error.message)), { code: response.error.code, data: response.error.data });
    return response.result;
  } }, { retryCount: 0 });
}
