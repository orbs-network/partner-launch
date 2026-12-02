import type { IncomingMessage, ServerResponse } from "node:http";
import { isAddress, zeroAddress } from "viem";
import { chainById } from "../src/config/supported-chains.js";
import { servingOrigin } from "./request-origin.js";

const API = "https://perps-api.orbs.network";
const addressPattern = /^0x[0-9a-f]{40}$/i;
const signaturePattern = /^0x[0-9a-f]{130}$/i;
const codePattern = /^[A-Z0-9_-]{1,30}$/;
async function boundedJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text.length > 16_384) throw new Error("Response too large");
  return JSON.parse(text);
}
const attempts = new Map<string, { count: number; until: number }>();

function allowReferralAttempt(req: IncomingMessage): boolean {
  const now = Date.now();
  for (const [key, entry] of attempts) if (entry.until <= now) attempts.delete(key);
  const forwarded = req.headers["x-vercel-forwarded-for"];
  const key = process.env.VERCEL && typeof forwarded === "string" ? forwarded.split(",")[0].trim() : req.socket.remoteAddress ?? "unknown";
  const entry = attempts.get(key);
  if (entry) return ++entry.count <= 20;
  if (attempts.size >= 10_000) return false;
  attempts.set(key, { count: 1, until: now + 60_000 });
  return true;
}

export async function perpsReferralHandler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  const reply = (status: number, value: object) => res.writeHead(status).end(JSON.stringify(value));
  if (req.method !== "GET" && req.method !== "POST") { res.setHeader("Allow", "GET, POST"); reply(405, { error: "Unsupported method." }); return; }
  if (!allowReferralAttempt(req)) { reply(429, { error: "Too many attempts. Try again shortly." }); return; }
  let data: Record<string, unknown>;
  try {
    if (req.method === "GET") data = Object.fromEntries(new URL(req.url ?? "/", "http://localhost").searchParams);
    else {
      if (!servingOrigin(req) || req.headers.origin !== servingOrigin(req) || (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin")) { reply(403, { error: "Submit from the partner portal." }); return; }
      if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json") { reply(415, { error: "Send JSON." }); return; }
      const parsed = (req as IncomingMessage & { body?: unknown }).body;
      const raw = typeof parsed === "string" ? parsed : JSON.stringify(parsed);
      if (!raw || Buffer.byteLength(raw) > 4096) throw new Error("Invalid body");
      const value: unknown = JSON.parse(raw);
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid body");
      data = value as Record<string, unknown>;
    }
  } catch { reply(400, { error: "Invalid request." }); return; }
  const chainId = typeof data.chainId === "string" && /^[1-9]\d*$/.test(data.chainId) ? Number(data.chainId) : 0;
  const address = typeof data.address === "string" ? data.address : "";
  if (!chainById(chainId) || !addressPattern.test(address) || !isAddress(address) || address.toLowerCase() === zeroAddress) { reply(400, { error: "Invalid wallet or network." }); return; }
  const headers: Record<string, string> = { Accept: "application/json", "X-Partner-Chain-Key": `global:${chainId}`, "X-Partner-ID": "global", "X-Chain-ID": String(chainId) };
  try {
    if (req.method === "GET") {
      const code = typeof data.code === "string" ? data.code.toUpperCase() : "";
      if (code && !codePattern.test(code)) { reply(400, { error: "Invalid affiliate ID." }); return; }
      const [codeResponse, userResponse] = await Promise.all([
        code ? fetch(`${API}/api/v1/referrals/check/${encodeURIComponent(code)}?partnerId=global`, { headers, redirect: "error", signal: AbortSignal.timeout(8000) }) : Promise.resolve(undefined),
        fetch(`${API}/api/v1/referrals/user/${address}?partnerId=global`, { headers, redirect: "error", signal: AbortSignal.timeout(8000) }),
      ]);
      if ((codeResponse && !codeResponse.ok) || !userResponse.ok) throw new Error("Unavailable");
      const codeInfo: unknown = codeResponse ? await boundedJson(codeResponse) : undefined, userInfo: unknown = await boundedJson(userResponse);
      if ((codeResponse && (!codeInfo || typeof codeInfo !== "object" || !("valid" in codeInfo) || typeof codeInfo.valid !== "boolean" || !("code" in codeInfo) || codeInfo.code !== code || !("partnerId" in codeInfo) || codeInfo.partnerId !== "global")) || !userInfo || typeof userInfo !== "object" || Array.isArray(userInfo)) throw new Error("Invalid response");
      const creator = codeInfo && typeof codeInfo === "object" && "creatorAddress" in codeInfo && typeof codeInfo.creatorAddress === "string" ? codeInfo.creatorAddress : undefined;
      if (codeInfo && typeof codeInfo === "object" && "valid" in codeInfo && codeInfo.valid && (!creator || !addressPattern.test(creator))) throw new Error("Invalid creator");
      const created = "createdCode" in userInfo && userInfo.createdCode && typeof userInfo.createdCode === "object" && "code" in userInfo.createdCode && typeof userInfo.createdCode.code === "string" ? userInfo.createdCode.code : undefined;
      if ("createdCode" in userInfo && userInfo.createdCode != null && !created) throw new Error("Invalid code");
      if (created && !codePattern.test(created)) throw new Error("Invalid code");
      reply(200, { ...(codeInfo && typeof codeInfo === "object" && "valid" in codeInfo ? { registered: codeInfo.valid } : {}), ...(creator ? { creatorAddress: creator } : {}), ...(created ? { createdCode: created } : {}) });
      return;
    }
    const action = data.action;
    if ((action !== "login" && action !== "create") || typeof data.signature !== "string" || !signaturePattern.test(data.signature) || !Number.isSafeInteger(data.timestamp) || Math.abs(Date.now() - Number(data.timestamp)) > 300_000) { reply(400, { error: "Invalid or expired wallet authorization." }); return; }
    let body: Record<string, unknown>;
    if (action === "login") {
      if (typeof data.sessionPublicKey !== "string" || !/^0x04[0-9a-f]{128}$/i.test(data.sessionPublicKey) || !Number.isSafeInteger(data.sessionExpiresAt) || Number(data.sessionExpiresAt) <= Date.now() || Number(data.sessionExpiresAt) > Date.now() + 14 * 86400_000) { reply(400, { error: "Invalid trading session." }); return; }
      body = { address, partnerId: "global", chainId: String(chainId), partnerChainKey: `global:${chainId}`, sessionPublicKey: data.sessionPublicKey, sessionExpiresAt: data.sessionExpiresAt, timestamp: data.timestamp, signature: data.signature };
    } else {
      if (typeof data.code !== "string" || !codePattern.test(data.code)) { reply(400, { error: "Invalid affiliate ID." }); return; }
      body = { user: address, partnerId: "global", code: data.code, timestamp: data.timestamp, signature: data.signature };
    }
    const upstream = await fetch(`${API}${action === "login" ? "/api/v1/auth/login" : "/api/v1/referrals/code"}`, { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(20_000) });
    const result: unknown = await boundedJson(upstream);
    if (!upstream.ok) {
      const code = result && typeof result === "object" && "code" in result && typeof result.code === "string" ? result.code : "";
      reply(upstream.status === 403 && code === "TRADING_NOT_ENABLED" ? 403 : upstream.status === 409 ? 409 : 503, { error: code === "TRADING_NOT_ENABLED" ? "Register a session before creating your affiliate ID." : "The Perps server could not complete this request. Please try again.", ...(code === "TRADING_NOT_ENABLED" ? { code } : {}) });
      return;
    }
    if (!result || typeof result !== "object" || (action === "login" ? !("success" in result) || result.success !== true : !("code" in result) || result.code !== data.code || !("partnerId" in result) || result.partnerId !== "global" || !("creatorAddress" in result) || typeof result.creatorAddress !== "string" || result.creatorAddress.toLowerCase() !== address.toLowerCase())) throw new Error("Invalid response");
    reply(200, { success: true });
  } catch { reply(503, { error: "The Perps server is temporarily unavailable. Please try again." }); }
}
