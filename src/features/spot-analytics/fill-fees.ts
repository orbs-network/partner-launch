import { portalFetch } from "../../lib/telemetry/portal-fetch.js";
import { formatUnits } from "viem";
import { withTimeout } from "@/lib/abort-signal";
import { isRecord } from "../onboarding/terms-policy";
import type { SpotOrderRef } from "./api";
import { SPOT_ORDER_SINK } from "./catalog";

interface Payout {
  id: string;
  chainId: number;
  token: string;
  amount: string;
  decimals?: number;
  usd?: number;
}

interface Fill {
  id: string;
  usd: number | null;
  volumeUsd: number | null;
  payouts: Payout[];
}

const txHash = /^0x[0-9a-f]{64}$/i;
const address = /^0x[0-9a-f]{40}$/i;
export const FEE_PAGE_SIZE = 24;

function tokenValue(chunk: Record<string, unknown>, token: string, amount: string) {
  if (!Array.isArray(chunk.oraclePricingData)) return;
  for (const oracle of chunk.oraclePricingData) {
    if (!isRecord(oracle) || !isRecord(oracle.message)) continue;
    for (const asset of [oracle.message.input, oracle.message.output]) {
      if (!isRecord(asset) || typeof asset.token !== "string" || asset.token.toLowerCase() !== token ||
          typeof asset.decimals !== "number" || !Number.isInteger(asset.decimals) || asset.decimals < 0 || asset.decimals > 255) continue;
      // Oracle USD prices use 18 decimals regardless of the token's own decimals.
      const rawPrice = asset.value;
      const price = typeof rawPrice === "number" || (typeof rawPrice === "string" && /^\d{1,78}$/.test(rawPrice)) ? Number(rawPrice) / 1e18 : NaN;
      const usd = Number(formatUnits(BigInt(amount), asset.decimals)) * price;
      return { decimals: asset.decimals, usd: price > 0 && Number.isFinite(usd) ? usd : undefined };
    }
  }
}

async function readOrderFees(order: SpotOrderRef, wallet: string, signal: AbortSignal): Promise<Fill[]> {
  const url = new URL("/orders", SPOT_ORDER_SINK);
  if (!txHash.test(order.hash)) throw new Error("Invalid Spot order hash.");
  url.search = new URLSearchParams({ hash: order.hash, chainId: String(order.chainId), exchange: order.adapter, limit: "1" }).toString();
  const response = await portalFetch(url, { signal: withTimeout(signal), headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("Spot fee details are temporarily unavailable.");
  const data: unknown = await response.json();
  const row: unknown = isRecord(data) && Array.isArray(data.orders) && data.orders.length === 1 ? data.orders[0] : null;
  const witness = isRecord(row) && isRecord(row.order) ? row.order.witness : undefined;
  if (!isRecord(row) || typeof row.hash !== "string" || row.hash.toLowerCase() !== order.hash.toLowerCase() ||
      !isRecord(witness) || Number(witness.chainId ?? witness.chainid) !== order.chainId ||
      !isRecord(witness.exchange) || typeof witness.exchange.adapter !== "string" || witness.exchange.adapter.toLowerCase() !== order.adapter ||
      !isRecord(row.metadata) || !Array.isArray(row.metadata.chunks)) throw new Error("Couldn’t verify the Spot fill details.");

  const fills: Fill[] = [];
  for (const chunk of row.metadata.chunks) {
    if (!isRecord(chunk) || chunk.settled !== true || chunk.status !== "success") continue;
    if (typeof chunk.txHash !== "string" || !txHash.test(chunk.txHash) || !Number.isSafeInteger(chunk.index)) throw new Error("Invalid settled Spot fill.");
    const tx = chunk.txHash.toLowerCase();
    const match = typeof chunk.displayOnlyFee === "string" && /^\$(\d+(?:\.\d{1,2})?)$/.exec(chunk.displayOnlyFee);
    const usd = match ? Number(match[1]) : NaN;
    const payouts: Payout[] = [];
    for (const event of Array.isArray(chunk.surplusEvents) ? chunk.surplusEvents : []) {
      if (!isRecord(event) || typeof event.ref !== "string" || event.ref.toLowerCase() !== wallet) continue;
      // V2 omits the unsigned log index when its value is zero.
      const logIndex = event.logIndex === undefined ? 0 : event.logIndex;
      if (typeof event.txHash !== "string" || event.txHash.toLowerCase() !== tx || typeof logIndex !== "number" || !Number.isSafeInteger(logIndex) || logIndex < 0 ||
          typeof event.token !== "string" || !address.test(event.token) || typeof event.refshare !== "string" ||
          !/^\d{1,78}$/.test(event.refshare)) throw new Error("Invalid Spot referral payout.");
      if (BigInt(event.refshare) === 0n) continue;
      const token = event.token.toLowerCase();
      payouts.push({ id: `${order.chainId}:${tx}:${logIndex}`, chainId: order.chainId, token, amount: event.refshare, ...tokenValue(chunk, token, event.refshare) });
    }
    const volumeUsd = typeof chunk.inToken === "string" && address.test(chunk.inToken) &&
      typeof chunk.inAmount === "string" && /^\d{1,78}$/.test(chunk.inAmount)
      ? tokenValue(chunk, chunk.inToken.toLowerCase(), chunk.inAmount)?.usd ?? null : null;
    fills.push({ volumeUsd, id: `${order.chainId}:${order.hash}:${tx}:${chunk.index}`, usd: Number.isFinite(usd) ? usd : null, payouts });
  }
  return fills;
}

export async function fetchFeePage(orders: SpotOrderRef[], start: number, wallet: string, signal: AbortSignal) {
  const page = orders.slice(start, start + FEE_PAGE_SIZE);
  const fills: Fill[] = [];
  let failed = 0;
  for (let i = 0; i < page.length; i += 4) {
    signal.throwIfAborted();
    const batch = await Promise.allSettled(page.slice(i, i + 4).map(order => readOrderFees(order, wallet, signal)));
    signal.throwIfAborted();
    for (const result of batch) {
      if (result.status === "fulfilled") fills.push(...result.value);
      else failed++;
    }
  }
  if (page.length && failed === page.length) throw new Error("Spot fee details are temporarily unavailable.");
  return { fills, nextOffset: start + page.length, failed };
}

export function summarizeFees(pages: Awaited<ReturnType<typeof fetchFeePage>>[]) {
  const fills = new Map<string, Fill>();
  const events = new Map<string, Payout>();
  for (const page of pages) for (const fill of page.fills) {
    if (!fills.has(fill.id) || fill.usd !== null) fills.set(fill.id, fill);
    for (const payout of fill.payouts) events.set(payout.id, payout);
  }
  const assets = new Map<string, { chainId: number; token: string; total: bigint; decimals?: number }>();
  let payoutUsd = 0, pricedPayouts = 0;
  for (const payout of events.values()) {
    if (payout.usd !== undefined) { payoutUsd += payout.usd; pricedPayouts++; }
    const key = `${payout.chainId}:${payout.token}`;
    const asset = assets.get(key) ?? { chainId: payout.chainId, token: payout.token, total: 0n };
    asset.total += BigInt(payout.amount);
    asset.decimals ??= payout.decimals;
    assets.set(key, asset);
  }
  let usd = 0, priced = 0;
  for (const fill of fills.values()) if (fill.usd !== null) { usd += fill.usd; priced++; }
  return { usd, priced, fills: fills.size, payoutUsd, pricedPayouts, payoutCount: events.size, payouts: [...assets.values()].map(({ chainId, token, total, decimals }) => ({
    chainId, token, amount: decimals === undefined ? total.toString() + " base units" : formatUnits(total, decimals),
  })) };
}
