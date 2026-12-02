import type { IncomingMessage, ServerResponse } from "node:http";
import { getAddress, isAddress, zeroAddress } from "viem";
import { chainById } from "../src/config/supported-chains.js";
import { validateAffiliateId } from "../src/features/onboarding/affiliate-id.js";
import { analyticsRanges, type PerpsAnalyticsRange } from "../src/features/perps-analytics/range.js";
import { buildAffiliateAnalyticsQuery, parseAffiliateAnalytics, type AffiliateActivity, type AffiliateReferral } from "../src/features/perps-analytics/affiliate-query.js";

const API = "https://perps-api.orbs.network/api/v1/referrals";
const BI = "https://api.bi.orbs.network/orbs-perps2.*/_search";
const MAX_ANALYTICS_REFERRALS = 1000;
const attempts = new Map<string, { count: number; until: number }>();

function allowAttempt(request: IncomingMessage): boolean {
  const now = Date.now();
  for (const [key, value] of attempts) if (value.until <= now) attempts.delete(key);
  const forwarded = request.headers["x-vercel-forwarded-for"];
  const key = process.env.VERCEL && typeof forwarded === "string" ? forwarded.split(",")[0].trim() : request.socket?.remoteAddress ?? "unknown";
  const current = attempts.get(key);
  if (current) return ++current.count <= 30;
  if (attempts.size >= 10_000) return false;
  attempts.set(key, { count: 1, until: now + 60_000 });
  return true;
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid referral response");
  return value as Record<string, unknown>;
}
async function json(url: string, init: RequestInit = {}, timeout = 8_000): Promise<unknown> {
  const response = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(timeout) });
  if (!response.ok) throw new Error("Analytics service unavailable");
  const text = await response.text();
  if (text.length > 2_000_000) throw new Error("Analytics response too large");
  return JSON.parse(text);
}

async function loadReferrals(id: string, chainId: number, now: number): Promise<AffiliateReferral[]> {
  const code = id.toUpperCase();
  const headers = { Accept: "application/json", "X-Partner-Chain-Key": `global:${chainId}`, "X-Partner-ID": "global", "X-Chain-ID": String(chainId) };
  const check = record(await json(`${API}/check/${encodeURIComponent(code)}?partnerId=global`, { headers }));
  if (check.valid !== true || check.code !== code || check.partnerId !== "global" || typeof check.creatorAddress !== "string" || !isAddress(check.creatorAddress, { strict: false }) || check.creatorAddress.toLowerCase() === zeroAddress) throw new Error("Affiliate unavailable");
  const creator = getAddress(check.creatorAddress.toLowerCase());
  const summary = record(await json(`${API}/user/${creator}?partnerId=global`, { headers }));
  const created = record(summary.createdCode);
  if (created.code !== code || !Array.isArray(summary.referredUsers)) throw new Error("Invalid referral summary");
  const seen = new Set<string>();
  return summary.referredUsers.map((value: unknown) => {
    const referral = record(value);
    if (typeof referral.userAddress !== "string" || !isAddress(referral.userAddress, { strict: false }) || referral.userAddress.toLowerCase() === zeroAddress ||
      !Number.isSafeInteger(referral.linkedAt) || Number(referral.linkedAt) <= 0 || Number(referral.linkedAt) > now) throw new Error("Invalid referral");
    const address = getAddress(referral.userAddress.toLowerCase());
    if (seen.has(address.toLowerCase())) throw new Error("Duplicate referral");
    seen.add(address.toLowerCase());
    return { address, linkedAt: Number(referral.linkedAt) };
  });
}

async function loadActivity(chainId: number, referrals: AffiliateReferral[], now: number, range: PerpsAnalyticsRange): Promise<AffiliateActivity | null> {
  if (!referrals.length) return { recordedVolume: 0, volume24h: 0, activity: { volume: 0, trades: 0, traders: 0, average: null, deposits: 0, withdrawals: 0, liquidations: 0, markets: [] } };
  if (referrals.length > MAX_ANALYTICS_REFERRALS) return null;
  try {
    return parseAffiliateAnalytics(await json(BI, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(buildAffiliateAnalyticsQuery(chainId, referrals, now, range)) }, 12_000));
  } catch { return null; }
}

/** Public referral data and BI activity are always scoped to the exact affiliate and lane. */
export async function perpsAffiliateAnalyticsHandler(request: IncomingMessage, response: ServerResponse): Promise<void> {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  const reply = (status: number, body: object) => response.writeHead(status).end(JSON.stringify(body));
  if (request.method !== "GET") { response.setHeader("Allow", "GET"); reply(405, { error: "Use GET." }); return; }
  if (!allowAttempt(request)) { reply(429, { error: "Too many requests. Try again shortly." }); return; }
  const params = new URL(request.url ?? "/", "http://localhost").searchParams;
  const ids = params.getAll("affiliateId"), chains = params.getAll("chainId"), ranges = params.getAll("range");
  const chainId = chains.length === 1 && /^[1-9]\d*$/.test(chains[0]) ? Number(chains[0]) : 0;
  if (ids.length !== 1 || validateAffiliateId(ids[0]) || !Number.isSafeInteger(chainId) || !chainById(chainId) || ranges.length !== 1 || !Object.hasOwn(analyticsRanges, ranges[0])) { reply(400, { error: "Invalid affiliate analytics scope." }); return; }
  try {
    const now = Date.now(), range = ranges[0] as PerpsAnalyticsRange;
    const referrals = await loadReferrals(ids[0], chainId, now);
    const activity = await loadActivity(chainId, referrals, now, range);
    reply(200, { affiliateId: ids[0], chainId, range, referralCount: referrals.length, activity, updatedAt: now });
  } catch { reply(503, { error: "Affiliate analytics is temporarily unavailable. Try again." }); }
}
