import { withTimeout } from "../../lib/abort-signal.js";
import { validateAffiliateId } from "../onboarding/affiliate-id";
import { readRecordedFees } from "./trading-fees";
import type { HistoryPoint } from "./history";
import type { Activity } from "./analytics-details";
import { fetchPerpsAnalytics, parseAnalyticsResponse, type PerpsAnalytics } from "./api";
import type { PerpsAnalyticsRange } from "./range";

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid analytics response");
  return value as Record<string, unknown>;
}
function nonnegative(value: unknown): value is number { return typeof value === "number" && Number.isFinite(value) && value >= 0; }
function validPoint(value: unknown) {
  const point = record(value);
  return nonnegative(point.timestamp) && Number.isSafeInteger(point.timestamp) && Number.isFinite(new Date(point.timestamp).getTime()) && nonnegative(point.value);
}
function readInterestHistory(value: unknown): HistoryPoint[] {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > 366) throw new Error("Invalid open interest history");
  return value.map(entry => {
    const point = record(entry);
    if (!nonnegative(point.timestamp) || !Number.isSafeInteger(point.timestamp) || !Number.isFinite(new Date(point.timestamp).getTime())
      || (point.value !== null && !nonnegative(point.value))) throw new Error("Invalid open interest snapshot");
    return { timestamp: point.timestamp, value: point.value };
  });
}

function validateActivity(value: unknown): Activity {
  const activity = record(value);
  if (!["volume", "deposits", "withdrawals"].every(key => nonnegative(activity[key])) ||
    !["trades", "traders", "liquidations"].every(key => nonnegative(activity[key]) && Number.isSafeInteger(activity[key])) ||
    (activity.average !== null && !nonnegative(activity.average)) || !Array.isArray(activity.markets) ||
    !activity.markets.every(value => { const market = record(value); return (market.intervals === undefined || (Array.isArray(market.intervals) && market.intervals.length <= 366 && market.intervals.every(validPoint))) && typeof market.symbol === "string" && nonnegative(market.volume) && nonnegative(market.trades) && Number.isSafeInteger(market.trades) && nonnegative(market.traders) && Number.isSafeInteger(market.traders); })) throw new Error("Invalid analytics response");
  // An older response can still provide totals while interval history is unavailable.
  const intervals = activity.intervals === undefined ? [] : activity.intervals;
  if (!Array.isArray(intervals) || intervals.length > 366 || !intervals.every(value => {
    const point = record(value);
    if (point.fees !== undefined) {
      if (!nonnegative(point.trades) || !Number.isSafeInteger(point.trades)) return false;
      const fees = record(point.fees);
      readRecordedFees(fees.micros, fees.trades, point.trades);
    }
    return nonnegative(point.timestamp) && Number.isSafeInteger(point.timestamp) && Number.isFinite(new Date(point.timestamp).getTime()) && nonnegative(point.value) && (point.trades === undefined || (nonnegative(point.trades) && Number.isSafeInteger(point.trades)));
  })) throw new Error("Invalid volume intervals");
  if (activity.flows !== undefined && (!Array.isArray(activity.flows) || activity.flows.length > 366 || !activity.flows.every(value => {
    const point = record(value);
    return nonnegative(point.timestamp) && Number.isSafeInteger(point.timestamp) && Number.isFinite(new Date(point.timestamp).getTime()) && typeof point.value === "number" && Number.isFinite(point.value);
  }))) throw new Error("Invalid collateral flows");
  return { ...activity, intervals } as Activity;
}

async function readAffiliateAnalytics(params: URLSearchParams, signal?: AbortSignal) {
  const response = await fetch(`/api/perps-affiliate-analytics?${params}`, { cache: "no-store", signal: withTimeout(signal) });
  if (response.status >= 500 || response.status === 408 || response.status === 429) return undefined;
  if (!response.ok) throw new Error("Affiliate analytics is unavailable");
  return record(await response.json());
}

async function loadAffiliateData(affiliateId: string, chainId: number, range: PerpsAnalyticsRange, signal?: AbortSignal, metric?: "open-interest") {
  if (validateAffiliateId(affiliateId) || !Number.isSafeInteger(chainId) || chainId <= 0) throw new Error("Invalid affiliate analytics scope");
  const params = new URLSearchParams({ affiliateId, chainId: String(chainId), range });
  if (metric) params.set("metric", metric);
  let data: Record<string, unknown> | undefined;
  try { data = await readAffiliateAnalytics(params, signal); }
  catch (error) {
    if (signal?.aborted || !(error instanceof Error) || (error.name !== "TimeoutError" && !(error instanceof TypeError))) throw error;
  }
  // The public network index remains reachable independently of the portal and Perps APIs.
  if (!data) return { network: { ...await fetchPerpsAnalytics("global", chainId, signal, range), scope: "network" as const } };
  if (data.affiliateId !== affiliateId || data.chainId !== chainId || data.range !== range || !Number.isSafeInteger(data.updatedAt) || Number(data.updatedAt) <= 0) throw new Error("Invalid analytics scope");
  if (data.scope === "network") {
    if (data.partnerId !== "global") throw new Error("Invalid network analytics scope");
    return { network: { ...parseAnalyticsResponse(data.network, Number(data.updatedAt)), scope: "network" as const } };
  }
  const indexedCount = data.indexedWalletCount;
  if (indexedCount === undefined ? !nonnegative(data.referralCount) || !Number.isSafeInteger(data.referralCount) :
    data.referralCount !== null || !nonnegative(indexedCount) || !Number.isSafeInteger(indexedCount) || indexedCount > 1000) throw new Error("Invalid analytics response");
  return { data, coverage: typeof indexedCount === "number" ? { indexedWalletCount: indexedCount } : {} };
}

export type InterestMetrics = Pick<PerpsAnalytics, "interestHistory" | "scope" | "openInterest" | "updatedAt" | "snapshotAt" | "indexedWalletCount"> & { openInterest24hAgo?: number | null };

export async function fetchAffiliateInterest(affiliateId: string, chainId: number, range: PerpsAnalyticsRange, signal?: AbortSignal): Promise<InterestMetrics> {
  const result = await loadAffiliateData(affiliateId, chainId, range, signal, "open-interest");
  if (result.network) return result.network;
  const openInterest24hAgo = nonnegative(result.data.openInterest24hAgo) ? result.data.openInterest24hAgo : null;
  return { ...result.coverage, openInterest24hAgo, interestHistory: readInterestHistory(result.data.interestHistory),
    updatedAt: Number(result.data.updatedAt), openInterest: null, snapshotAt: null };
}

export async function fetchAffiliateAnalytics(affiliateId: string, chainId: number, range: PerpsAnalyticsRange, signal?: AbortSignal): Promise<PerpsAnalytics> {
  const result = await loadAffiliateData(affiliateId, chainId, range, signal);
  if (result.network) return result.network;
  const { data, coverage } = result;
  const base = { ...coverage, interestHistory: [], platform: null, snapshotAt: null, openInterest: null, firstTradeAt: null, updatedAt: Number(data.updatedAt) };
  if (data.activity === null) throw new Error(Number(data.referralCount) > 1000 ? "Trading activity is not available for more than 1,000 linked wallets." : "Affiliate trading activity is temporarily unavailable.");
  const metrics = record(data.activity);
  if (!nonnegative(metrics.recordedVolume) || !nonnegative(metrics.volume24h)) throw new Error("Invalid analytics response");
  const prior = metrics.previous == null ? null : record(metrics.previous);
  const totals = metrics.lifetime == null ? null : record(metrics.lifetime);
  if (prior && (!nonnegative(prior.trades) || !Number.isSafeInteger(prior.trades) || !nonnegative(prior.volume))) throw new Error("Invalid previous period");
  if (totals && (!nonnegative(totals.trades) || !Number.isSafeInteger(totals.trades) || !nonnegative(totals.deposits) || !nonnegative(totals.withdrawals))) throw new Error("Invalid lifetime metrics");
  const daily = metrics.dailyTrades == null ? null : record(metrics.dailyTrades);
  const dailyTrades = daily && nonnegative(daily.current) && Number.isSafeInteger(daily.current) && nonnegative(daily.prior) && Number.isSafeInteger(daily.prior)
    ? { current: daily.current, prior: daily.prior } : null;
  return { ...base, dailyTrades, previous: prior as PerpsAnalytics["previous"], lifetime: totals as PerpsAnalytics["lifetime"],
    recordedVolume: metrics.recordedVolume, volume24h: metrics.volume24h, activity: validateActivity(metrics.activity) };
}
