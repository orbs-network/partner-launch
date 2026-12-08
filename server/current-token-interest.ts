import { isAddress, zeroAddress } from "viem";
import { marketToken } from "../src/lib/market-token.js";
import { executedTrades } from "../src/features/perps-analytics/activity-query.js";
import { record } from "../src/features/perps-analytics/history.js";
import { readBoundedJson } from "./bounded-json.js";
import { MAX_ANALYTICS_REFERRALS, searchPerpsAnalytics } from "./perps-analytics-search.js";

export async function indexedTraders(partnerId: string, chainId: number, signal: AbortSignal) {
  const response = record(await searchPerpsAnalytics("orbs-perps2.*", {
    size: 0, track_total_hits: false, timeout: "7s",
    query: { bool: { filter: [executedTrades, { term: { "partnerId.keyword": partnerId } }, { term: { "chainId.keyword": String(chainId) } }] } },
    aggs: { wallets: { terms: { field: "user.keyword", size: MAX_ANALYTICS_REFERRALS } } },
  }, undefined, signal));
  const wallets = record(record(response.aggregations).wallets);
  if (response.timed_out !== false || record(response._shards).failed !== 0 || wallets.sum_other_doc_count !== 0 || !Array.isArray(wallets.buckets)) {
    throw new Error("Incomplete trader coverage");
  }
  return [...new Set(wallets.buckets.map(bucket => {
    const address = record(bucket).key;
    if (typeof address !== "string" || !isAddress(address, { strict: false }) || address.toLowerCase() === zeroAddress) throw new Error("Invalid trader");
    return address.toLowerCase();
  }))];
}

export function addAccountInterest(totals: Map<string, bigint>, response: unknown, address: string) {
  const account = record(response);
  const user = record(account.user).address;
  if (typeof user !== "string" || user.toLowerCase() !== address.toLowerCase() || !Array.isArray(account.positions)) throw new Error("Invalid account");
  for (const item of account.positions) {
    const { quantity, markPrice, symbol } = record(item);
    if (typeof quantity !== "string" || !/^-?\d{1,78}$/.test(quantity)) throw new Error("Invalid quantity");
    const size = BigInt(quantity);
    if (!size) continue;
    if (typeof symbol !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_./-]{0,63}$/.test(symbol) ||
        typeof markPrice !== "string" || !/^\d{1,78}$/.test(markPrice) || BigInt(markPrice) <= 0n) throw new Error("Unpriced position");
    // Perps quantity is 1e8, oracle price is 1e18 and the reported USD amount is 1e6.
    const micros = (size < 0n ? -size : size) * BigInt(markPrice) / (10n ** 20n);
    const token = marketToken(symbol);
    if (micros > 0n) totals.set(token, (totals.get(token) ?? 0n) + micros);
  }
}

export async function topTokenInterest(partnerId: string, chainId: number, addresses: string[], signal: AbortSignal) {
  if (addresses.length > MAX_ANALYTICS_REFERRALS) throw new Error("Too many traders");
  const totals = new Map<string, bigint>();
  const headers = { Accept: "application/json", "X-Partner-ID": partnerId, "X-Chain-ID": String(chainId), "X-Partner-Chain-Key": `${partnerId}:${chainId}` };
  for (let start = 0; start < addresses.length; start += 4) {
    signal.throwIfAborted();
    await Promise.all(addresses.slice(start, start + 4).map(async address => {
      const response = await fetch(`https://perps-api.orbs.network/api/v1/user/${address}`, { headers, signal, cache: "no-store", redirect: "error" });
      if (!response.ok) throw new Error("Current positions unavailable");
      addAccountInterest(totals, await readBoundedJson(response, 1_000_000), address);
    }));
  }
  return [...totals].sort(([a, x], [b, y]) => x === y ? a.localeCompare(b) : x > y ? -1 : 1)
    .slice(0, 5).map(([token, micros]) => ({ token, usd: Number(micros) / 1_000_000 }));
}
