import { getAddress, isAddress, zeroAddress } from "viem";
import { API_TIMEOUT_MS } from "../src/config/api-timeout.js";
import type { AffiliateReferral } from "../src/features/perps-analytics/affiliate-query.js";
import { record } from "../src/features/perps-analytics/history.js";
import { fetchRead } from "../src/lib/fetch-read.js";
import { readBoundedJson } from "./bounded-json.js";

const BI = "https://api.bi.orbs.network";
export const MAX_ANALYTICS_REFERRALS = 1000;

export async function searchPerpsAnalytics(index: "orbs-perps2.*" | "orbs-perps-v2-frontend-0.3.*", query: unknown, filterPath?: string, signal?: AbortSignal): Promise<unknown> {
  const url = new URL(`${BI}/${index}/_search`);
  if (filterPath) url.searchParams.set("filter_path", filterPath);
  const response = await fetchRead(url.toString(), {
    method: "POST", cache: "no-store", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(query),
  }, fetch, true);
  if (!response.ok) throw new Error("Analytics search unavailable");
  return readBoundedJson(response, 2_000_000);
}

/** Frontend success events only cover links observed by that client. */
export async function loadIndexedReferrals(id: string, chainId: number, now: number): Promise<AffiliateReferral[]> {
  const result = record(await searchPerpsAnalytics("orbs-perps-v2-frontend-0.3.*", {
    size: 0, timeout: `${API_TIMEOUT_MS}ms`, track_total_hits: false,
    query: { bool: { filter: [
      { term: { "event.keyword": "referral-enter-code-success" } },
      { term: { "referralPartnerId.keyword": "global" } }, { term: { chainId } },
      { term: { "referralCode.keyword": { value: id.toUpperCase(), case_insensitive: true } } },
      { range: { referralLinkedAt: { gt: 0, lte: now } } },
    ] } },
    aggs: { wallets: {
      terms: { field: "walletAddress.keyword", size: MAX_ANALYTICS_REFERRALS },
      aggs: { linkedAt: { max: { field: "referralLinkedAt" } } },
    } },
  }));
  if (result.timed_out !== false || record(result._shards).failed !== 0) throw new Error("Incomplete referral search");
  const { buckets } = record(record(result.aggregations).wallets);
  if (!Array.isArray(buckets) || buckets.length > MAX_ANALYTICS_REFERRALS) throw new Error("Invalid referral search");
  const wallets = new Map<string, number>();
  for (const entry of buckets) {
    const { key, linkedAt } = record(entry);
    const timestamp = record(linkedAt).value;
    if (typeof key !== "string" || !isAddress(key, { strict: false }) || key.toLowerCase() === zeroAddress ||
        typeof timestamp !== "number" || !Number.isSafeInteger(timestamp) || timestamp <= 0 || timestamp > now) continue;
    const address = getAddress(key.toLowerCase());
    wallets.set(address, Math.max(timestamp, wallets.get(address) ?? 0));
  }
  return Array.from(wallets, ([address, linkedAt]) => ({ address, linkedAt }));
}
