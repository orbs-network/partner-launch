import type { IncomingMessage, ServerResponse } from "node:http";
import { isIP } from "node:net";
import { chainById } from "../src/config/supported-chains.js";
import { servingOrigin } from "./request-origin.js";
import { rpcUrl } from "./rpc-config.js";

const methods = new Set(["eth_chainId", "net_version", "eth_blockNumber", "eth_call", "eth_estimateGas", "eth_gasPrice", "eth_maxPriorityFeePerGas", "eth_feeHistory", "eth_getBalance", "eth_getCode", "eth_getTransactionCount", "eth_getLogs", "eth_getBlockByNumber", "eth_getBlockByHash", "eth_getTransactionByHash", "eth_getTransactionReceipt"]);
const checks = new Map<string, { expires: number; promise: Promise<void> }>();
const attempts = new Map<string, { until: number; count: number }>();
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

async function assertNetwork(chainId: number, endpoint: string): Promise<void> {
  const key = `${chainId}:${endpoint}`;
  const old = checks.get(key);
  if (old && old.expires > Date.now()) return old.promise;
  const promise = (async () => {
    const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }), signal: AbortSignal.timeout(10_000), redirect: "error", cache: "no-store" });
    if (!response.ok) throw new Error("Network unavailable");
    const data: unknown = await response.json();
    if (!record(data) || typeof data.result !== "string" || !/^0x[\da-f]+$/i.test(data.result) || BigInt(data.result) !== BigInt(chainId)) throw new Error("Wrong network");
  })();
  checks.set(key, { expires: Date.now() + 60_000, promise });
  try { await promise; } catch (error) { if (checks.get(key)?.promise === promise) checks.delete(key); throw error; }
}

export async function rpcProxyHandler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  res.setHeader("Content-Type", "application/json; charset=utf-8"); res.setHeader("Cache-Control", "no-store");
  const reply = (status: number, value: unknown) => { res.writeHead(status).end(JSON.stringify(value)); };
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); reply(405, { error: "Use POST." }); return; }
  const origin = servingOrigin(req);
  if (!origin || req.headers.origin !== origin || (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin") || req.headers["content-type"]?.split(";")[0].trim() !== "application/json") { reply(403, { error: "Use the partner portal." }); return; }
  const now = Date.now();
  for (const [key, entry] of attempts) if (entry.until <= now) attempts.delete(key);
  const forwarded = req.headers["x-vercel-forwarded-for"];
  const rawIp = process.env.VERCEL && typeof forwarded === "string" ? forwarded.split(",")[0].trim() : req.socket.remoteAddress;
  const ip = rawIp && isIP(rawIp) ? rawIp : "unknown";
  let entry = attempts.get(ip);
  if (!entry) { if (attempts.size >= 10_000) attempts.delete(attempts.keys().next().value!); entry = { until: now + 60_000, count: 0 }; attempts.set(ip, entry); }
  if (++entry.count > 600) { res.setHeader("Retry-After", "60"); reply(429, { error: "RPC request limit reached. Try again shortly." }); return; }
  const params = new URL(req.url ?? "/", "http://localhost").searchParams.getAll("chainId");
  const chainId = params.length === 1 && /^[1-9]\d*$/.test(params[0]) ? Number(params[0]) : 0;
  if (!Number.isSafeInteger(chainId) || (!chainById(chainId) && chainId !== 1 && chainId !== 10)) { reply(400, { error: "Unsupported network." }); return; }
  let body: unknown;
  try {
    const parsed = (req as IncomingMessage & { body?: unknown }).body;
    let raw: string;
    if (parsed !== undefined) raw = typeof parsed === "string" ? parsed : JSON.stringify(parsed);
    else { const chunks: Buffer[] = []; let size = 0; for await (const chunk of req) { const part = Buffer.from(chunk); size += part.length; if (size > 65536) throw new Error(); chunks.push(part); } raw = Buffer.concat(chunks).toString("utf8"); }
    if (Buffer.byteLength(raw) > 65536) throw new Error();
    body = JSON.parse(raw);
  } catch { reply(400, { error: "Invalid RPC request." }); return; }
  const calls = Array.isArray(body) ? body : [body];
  if (!calls.length || calls.length > 50 || calls.some(call => !record(call) || call.jsonrpc !== "2.0" || typeof call.method !== "string" || !methods.has(call.method) || !(call.id === null || typeof call.id === "string" || typeof call.id === "number") || (call.params !== undefined && !Array.isArray(call.params)))) { reply(400, { error: "Unsupported RPC request." }); return; }
  const validLogFilter = (call: unknown) => {
    if (!record(call) || call.method !== "eth_getLogs") return true;
    const filter = Array.isArray(call.params) ? call.params[0] : undefined;
    if (!record(filter)) return false;
    if (typeof filter.blockHash === "string" && /^0x[\da-f]{64}$/i.test(filter.blockHash)) return filter.fromBlock === undefined && filter.toBlock === undefined;
    if (typeof filter.fromBlock !== "string" || typeof filter.toBlock !== "string" || !/^0x[\da-f]{1,16}$/i.test(filter.fromBlock) || !/^0x[\da-f]{1,16}$/i.test(filter.toBlock)) return false;
    const from = BigInt(filter.fromBlock), to = BigInt(filter.toBlock);
    return to >= from && to - from <= 5000n;
  };
  if (!calls.every(validLogFilter)) { reply(400, { error: "Choose a bounded log block range." }); return; }
  try {
    const endpoint = rpcUrl(chainId);
    await assertNetwork(chainId, endpoint);
    const upstream = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(12_000), redirect: "error", cache: "no-store" });
    if (upstream.status === 429) { reply(429, { error: "RPC rate limit reached. Try again shortly." }); return; }
    if (!upstream.ok) throw new Error("RPC failed");
    const raw = await upstream.text(); if (raw.length > 2_000_000) throw new Error("RPC response too large");
    const payload: unknown = JSON.parse(raw);
    const sanitize = (value: unknown) => record(value) && record(value.error) ? { jsonrpc: "2.0", id: value.id, error: { code: typeof value.error.code === "number" ? value.error.code : -32000, message: "RPC request failed." } } : value;
    reply(200, Array.isArray(payload) ? payload.map(sanitize) : sanitize(payload));
  } catch { reply(502, { error: "RPC service is temporarily unavailable." }); }
}
