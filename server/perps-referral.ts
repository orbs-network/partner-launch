import { readBoundedJson } from "./bounded-json.js";
import { API_TIMEOUT_MS } from "../src/config/api-timeout.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import { isAddress, zeroAddress } from "viem";
import { chainById } from "../src/config/supported-chains.js";
import { referralCodeStatus, referralHeaders, rememberReferralOwner, walletCreatedCode } from "./referral-registry.js";
import { servingOrigin } from "./request-origin.js";
import { isReferralCode } from "../src/features/onboarding/affiliate-id.js";

const API = "https://perps-api.orbs.network";
const addressPattern = /^0x[0-9a-f]{40}$/i;
const signaturePattern = /^0x[0-9a-f]{130}$/i;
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
  const chainId = typeof data.chainId === "string" && /^[1-9]\d*$/.test(data.chainId) ? Number(data.chainId) : undefined;
  const address = typeof data.address === "string" ? data.address : "";
  if (((req.method === "POST" || data.chainId !== undefined) && !chainById(chainId ?? 0)) || !addressPattern.test(address) || !isAddress(address) || address.toLowerCase() === zeroAddress) { reply(400, { error: "Invalid wallet or network." }); return; }
  const headers = referralHeaders(chainId);
  try {
    if (req.method === "GET") {
      const code = typeof data.code === "string" ? data.code.toUpperCase() : "";
      if (code && !isReferralCode(code)) { reply(400, { error: "Invalid Dex ID." }); return; }
      const [status, created] = await Promise.all([
        code ? referralCodeStatus(code, fetch, chainId) : undefined,
        walletCreatedCode(address),
      ]);
      if (chainId && status?.registered && status.creatorAddress) rememberReferralOwner(chainId, code, status.creatorAddress);
      reply(200, { ...status, ...(created ? { createdCode: created } : {}) });
      return;
    }
    const action = data.action;
    if (action !== "login" || typeof data.signature !== "string" || !signaturePattern.test(data.signature) || !Number.isSafeInteger(data.timestamp) || Math.abs(Date.now() - Number(data.timestamp)) > 300_000) { reply(400, { error: "Invalid or expired wallet authorization." }); return; }
    if (typeof data.sessionPublicKey !== "string" || !/^0x04[0-9a-f]{128}$/i.test(data.sessionPublicKey) || !Number.isSafeInteger(data.sessionExpiresAt) || Number(data.sessionExpiresAt) <= Date.now() || Number(data.sessionExpiresAt) > Date.now() + 14 * 86400_000) { reply(400, { error: "Invalid trading session." }); return; }
    const body = { address, partnerId: "global", chainId: String(chainId), partnerChainKey: `global:${chainId}`, sessionPublicKey: data.sessionPublicKey, sessionExpiresAt: data.sessionExpiresAt, timestamp: data.timestamp, signature: data.signature };
    const upstream = await fetch(`${API}/api/v1/auth/login`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
    const result: unknown = await readBoundedJson(upstream, 16_384);
    if (!upstream.ok) { reply(503, { error: "The Perps server could not enable the trading connection. Please try again." }); return; }
    if (!result || typeof result !== "object" || !("success" in result) || result.success !== true) throw new Error("Invalid login response");
    reply(200, { success: true });
  } catch { reply(503, { error: "The Perps server is temporarily unavailable. Please try again." }); }
}
