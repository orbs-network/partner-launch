import { API_TIMEOUT_MS } from "../src/config/api-timeout.js";
import { lastInterestInterval, readInterest24hAgo } from "../src/features/perps-analytics/interest-comparison.js";
import { loadAffiliateOpenInterest } from "./affiliate-open-interest.js";
import { readBoundedJson } from "./bounded-json.js";
import { requestDatabase } from "./request-database.js";
import { getPerpsAffiliateOwner } from "./request-repository.js";
import { referralHeaders } from "./referral-registry.js";
import { loadIndexedReferrals, MAX_ANALYTICS_REFERRALS, searchPerpsAnalytics } from "./perps-analytics-search.js";
import { fetchRead } from "../src/lib/fetch-read.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import { getAddress, isAddress, zeroAddress } from "viem";
import { chainById } from "../src/config/supported-chains.js";
import { validateAffiliateId } from "../src/features/onboarding/affiliate-id.js";
import { isAnalyticsRange } from "../src/lib/analytics-range.js";
import type { PerpsAnalyticsRange } from "../src/features/perps-analytics/range.js";
import { buildAnalyticsQuery } from "../src/features/perps-analytics/api.js";
import { buildAffiliateAnalyticsQuery, parseAffiliateAnalytics, type AffiliateActivity, type AffiliateReferral } from "../src/features/perps-analytics/affiliate-query.js";

const API = "https://perps-api.orbs.network/api/v1/referrals";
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
async function loadReferrals(id: string, owner: string, chainId: number, now: number): Promise<AffiliateReferral[] | undefined> {
  if (!isAddress(owner, { strict: false }) || owner.toLowerCase() === zeroAddress) throw new Error("Invalid workspace owner");
  const creator = getAddress(owner.toLowerCase());
  let response: Response;
  try {
    response = await fetchRead(`${API}/user/${creator}?partnerId=global`, { headers: referralHeaders(chainId), cache: "no-store" });
  } catch { return undefined; }
  if (response.status === 408 || response.status === 429 || response.status >= 500) return undefined;
  if (!response.ok) throw new Error("Invalid referral response");
  let body: unknown;
  try { body = await readBoundedJson(response, 2_000_000); }
  catch (error) {
    if (error instanceof TypeError || (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError"))) return undefined;
    throw error;
  }
  const summary = record(body);
  const created = record(summary.createdCode);
  if (created.code !== id.toUpperCase() || !Array.isArray(summary.referredUsers)) throw new Error("Invalid referral summary");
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
  if (!referrals.length) return { dailyTrades: { current: 0, prior: 0 }, lifetime: { trades: 0, deposits: 0, withdrawals: 0 }, previous: { trades: 0, volume: 0 }, recordedVolume: 0, volume24h: 0, activity: { volume: 0, trades: 0, traders: 0, average: null, deposits: 0, withdrawals: 0, liquidations: 0, intervals: [], markets: [] } };
  if (referrals.length > MAX_ANALYTICS_REFERRALS) return null;
  try {
    return parseAffiliateAnalytics(await searchPerpsAnalytics("orbs-perps2.*", buildAffiliateAnalyticsQuery(chainId, referrals, now, range)));
  } catch { return null; }
}

/** Affiliate figures and shared-network figures have separate response scopes. */
export async function perpsAffiliateAnalyticsHandler(request: IncomingMessage, response: ServerResponse): Promise<void> {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  const reply = (status: number, body: object) => response.writeHead(status).end(JSON.stringify(body));
  if (request.method !== "GET") { response.setHeader("Allow", "GET"); reply(405, { error: "Use GET." }); return; }
  if (!allowAttempt(request)) { reply(429, { error: "Too many requests. Try again shortly." }); return; }
  const params = new URL(request.url ?? "/", "http://localhost").searchParams;
  const ids = params.getAll("affiliateId"), chains = params.getAll("chainId"), ranges = params.getAll("range");
  const metrics = params.getAll("metric");
  if (metrics.length && (metrics.length !== 1 || metrics[0] !== "open-interest")) { reply(400, { error: "Invalid analytics metric." }); return; }
  const chainId = chains.length === 1 && /^[1-9]\d*$/.test(chains[0]) ? Number(chains[0]) : 0;
  if (ids.length !== 1 || validateAffiliateId(ids[0]) || !Number.isSafeInteger(chainId) || !chainById(chainId) || ranges.length !== 1 || !isAnalyticsRange(ranges[0])) { reply(400, { error: "Invalid affiliate analytics scope." }); return; }
  try {
    const now = Date.now(), range = ranges[0] as PerpsAnalyticsRange;
    const owner = await getPerpsAffiliateOwner(requestDatabase(), ids[0], chainId);
    if (!owner) { reply(404, { error: "No Perps workspace matches this Dex ID and network." }); return; }
    const verified = await loadReferrals(ids[0], owner, chainId, now);
    const referrals = verified ?? await loadIndexedReferrals(ids[0], chainId, now).catch(() => []);
    const scope = { affiliateId: ids[0], chainId, range, updatedAt: now };
    if (verified === undefined && !referrals.length) {
      const network = await searchPerpsAnalytics("orbs-perps2.*", buildAnalyticsQuery("global", chainId, now, range));
      reply(200, { ...scope, scope: "network", partnerId: "global", network });
      return;
    }
    const coverage = { referralCount: verified?.length ?? null,
      ...(verified === undefined ? { indexedWalletCount: referrals.length } : {}) };
    if (metrics[0] === "open-interest") {
      const interestHistory = await loadAffiliateOpenInterest(chainId, referrals, now, range).catch(() => null);
      const latest = lastInterestInterval(interestHistory ?? [], now, range);
      // Give the optional comparison only the time left in the existing request.
      const remaining = API_TIMEOUT_MS - (Date.now() - now) - 500;
      const openInterest24hAgo = latest && remaining > 0 ? await readInterest24hAgo(query => searchPerpsAnalytics("orbs-perps2.*", query,
        "timed_out,_shards.failed,aggregations.contributors.buckets.latest.top", AbortSignal.timeout(remaining)),
        latest.end, { partnerId: "global", chainIds: [String(chainId)] }, referrals).catch(() => null) : null;
      reply(200, { ...scope, ...coverage, scope: "affiliate", interestHistory, openInterest24hAgo });
    } else {
      const activity = await loadActivity(chainId, referrals, now, range);
      reply(200, { ...scope, ...coverage, scope: "affiliate", activity });
    }
  } catch { reply(503, { error: "Affiliate analytics is temporarily unavailable. Try again." }); }
}
