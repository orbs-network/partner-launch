import { chainById } from "../src/config/supported-chains.js";
import { validateAffiliateId } from "../src/features/onboarding/affiliate-id.js";
import { loadIndexedReferrals } from "./perps-analytics-search.js";
import { getPerpsAffiliateOwner } from "./request-repository.js";
import { requestDatabase } from "./request-database.js";
import { readBoundedJson } from "./bounded-json.js";
import { referralHeaders } from "./referral-registry.js";
import { fetchRead } from "../src/lib/fetch-read.js";
import { sharedSnapshot } from "./shared-snapshot.js";
import { getAddress, isAddress, zeroAddress } from "viem";
import type { IncomingMessage } from "node:http";
import type { AffiliateReferral } from "../src/features/perps-analytics/affiliate-query.js";

const API = "https://perps-api.orbs.network/api/v1/referrals";
const attempts = new Map<string, { count: number; until: number }>();

export function allowAnalyticsAttempt(request: IncomingMessage): boolean {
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
export async function loadReferrals(id: string, owner: string, chainId: number, now: number): Promise<AffiliateReferral[] | undefined> {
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

export class UnknownAnalyticsWorkspace extends Error {}
export class ReferralCoverageUnavailable extends Error {}
export interface ReferralScope { referrals: AffiliateReferral[]; indexed: boolean }

// Analytics, open interest and trader metrics refresh together; resolve the owner and referral list once per minute.
const referralScopes = sharedSnapshot<ReferralScope>(60_000);

/** Verified referrals when perps-api answers, otherwise indexed links. Unknown or uncovered scopes are not cached. */
export function analyticsReferrals(affiliateId: string, chainId: number): Promise<ReferralScope> {
  return referralScopes(JSON.stringify([affiliateId, chainId]), async () => {
    const now = Date.now();
    const owner = await getPerpsAffiliateOwner(requestDatabase(), affiliateId, chainId);
    if (!owner) throw new UnknownAnalyticsWorkspace("Unknown workspace");
    const verified = await loadReferrals(affiliateId, owner, chainId, now);
    const referrals = verified ?? await loadIndexedReferrals(affiliateId, chainId, now);
    if (!verified && !referrals.length) throw new ReferralCoverageUnavailable("Referral coverage unavailable");
    return { referrals, indexed: verified === undefined };
  });
}

export function parseTraderScope(params: URLSearchParams) {
  const partnerId = params.get("partnerId") ?? "", chainId = Number(params.get("chainId")), affiliateId = params.get("affiliateId");
  if (params.getAll("partnerId").length !== 1 || params.getAll("chainId").length !== 1 || params.getAll("affiliateId").length > 1 ||
      !/^(?:[a-z0-9-]{1,64}|QuickSwap1)$/.test(partnerId) || !chainById(chainId) ||
      (affiliateId !== null && (validateAffiliateId(affiliateId) || partnerId !== "global"))) return null;
  return { partnerId, chainId, affiliateId };
}
