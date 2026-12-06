import { readBoundedJson } from "./bounded-json.js";
import { fetchRead } from "../src/lib/fetch-read.js";
import { isRecord } from "../src/features/onboarding/terms-policy.js";
import { isReferralCode } from "../src/features/onboarding/affiliate-id.js";

const REFERRAL_CHECK = "https://perps-api.orbs.network/api/v1/referrals/check/";
const recentOwners = new Map<string, { address: string; expiresAt: number }>();

export function referralHeaders(chainId?: number): Record<string, string> {
  return chainId === undefined ? { Accept: "application/json" } : {
    Accept: "application/json", "X-Partner-Chain-Key": `global:${chainId}`, "X-Partner-ID": "global", "X-Chain-ID": String(chainId),
  };
}

// Only called after the Perps service confirms the creator in a read or creation response.
export function rememberReferralOwner(chainId: number, code: string, address: string) {
  if (recentOwners.size >= 1000) recentOwners.delete(recentOwners.keys().next().value!);
  recentOwners.set(`${chainId}:${code.toUpperCase()}`, { address, expiresAt: Date.now() + 60_000 });
}

/** A lookup is advisory; only referral creation can reserve a code in the Perps service. */
export async function referralCodeStatus(id: string, fetcher: typeof fetch = fetch, chainId?: number): Promise<{ registered: boolean; creatorAddress?: string }> {
  if (!isReferralCode(id)) throw new Error("Invalid Dex ID.");
  const url = new URL(`${REFERRAL_CHECK}${encodeURIComponent(id.toUpperCase())}`);
  url.searchParams.set("partnerId", "global");
  const response = await fetchRead(url, { headers: referralHeaders(chainId), redirect: "error", cache: "no-store" }, fetcher);
  if (!response.ok) throw new Error("Dex ID availability is temporarily unavailable.");
  const data: unknown = await readBoundedJson(response, 16_384);
  if (!data || typeof data !== "object" || Array.isArray(data) || !("valid" in data) || typeof data.valid !== "boolean" ||
      !("code" in data) || data.code !== id.toUpperCase() || !("partnerId" in data) || data.partnerId !== "global")
    throw new Error("Invalid referral service response.");
  if (data.valid && (!("creatorAddress" in data) || typeof data.creatorAddress !== "string" || !/^0x[0-9a-f]{40}$/i.test(data.creatorAddress))) throw new Error("Invalid referral service response.");
  return { registered: data.valid, ...(data.valid && "creatorAddress" in data && typeof data.creatorAddress === "string" ? { creatorAddress: data.creatorAddress } : {}) };
}

export async function walletCreatedCode(chainId: number, address: string, fetcher: typeof fetch = fetch): Promise<string | undefined> {
  if (!/^0x[0-9a-f]{40}$/i.test(address)) throw new Error("Invalid wallet.");
  const response = await fetchRead(`https://perps-api.orbs.network/api/v1/referrals/user/${address}?partnerId=global`, {
    headers: referralHeaders(chainId), cache: "no-store", redirect: "error",
  }, fetcher);
  if (!response.ok) throw new Error("Affiliate wallet lookup unavailable.");
  const info: unknown = await readBoundedJson(response, 1_000_000);
  if (!isRecord(info)) throw new Error("Invalid affiliate wallet response.");
  if (info.createdCode == null) return undefined;
  if (!isRecord(info.createdCode) || typeof info.createdCode.code !== "string" || info.createdCode.code !== info.createdCode.code.toUpperCase() || !isReferralCode(info.createdCode.code)) throw new Error("Invalid Dex ID.");
  return info.createdCode.code;
}

export async function submissionReferralStatus(id: string, chainId: number, address: string, fetcher: typeof fetch = fetch): Promise<{ registered: boolean; creatorAddress?: string; otherCode?: string }> {
  const recent = recentOwners.get(`${chainId}:${id.toUpperCase()}`);
  if (recent && recent.expiresAt > Date.now()) return { registered: true, creatorAddress: recent.address };
  const byCode = await referralCodeStatus(id, fetcher, chainId).catch(() => undefined);
  if (byCode?.registered) return byCode;
  // A fresh creation can appear in the owner's record before the code index updates.
  const created = await walletCreatedCode(chainId, address, fetcher);
  if (created === id.toUpperCase()) return { registered: true, creatorAddress: address };
  if (created) return { registered: false, otherCode: created };
  if (!byCode) throw new Error("Affiliate registry unavailable.");
  return { registered: false, creatorAddress: undefined };
}
