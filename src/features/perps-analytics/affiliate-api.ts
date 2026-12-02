import { validateAffiliateId } from "../onboarding/affiliate-id";
import type { Activity } from "./analytics-details";
import type { PerpsAnalytics } from "./api";
import type { PerpsAnalyticsRange } from "./range";

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid analytics response");
  return value as Record<string, unknown>;
}
function nonnegative(value: unknown): value is number { return typeof value === "number" && Number.isFinite(value) && value >= 0; }
function validateActivity(value: unknown): Activity {
  const activity = record(value);
  if (!["volume", "deposits", "withdrawals"].every(key => nonnegative(activity[key])) ||
    !["trades", "traders", "liquidations"].every(key => nonnegative(activity[key]) && Number.isSafeInteger(activity[key])) ||
    (activity.average !== null && !nonnegative(activity.average)) || !Array.isArray(activity.markets) ||
    !activity.markets.every(value => { const market = record(value); return typeof market.symbol === "string" && nonnegative(market.volume) && nonnegative(market.trades) && Number.isSafeInteger(market.trades) && nonnegative(market.traders) && Number.isSafeInteger(market.traders); })) throw new Error("Invalid analytics response");
  return activity as Activity;
}

export async function fetchAffiliateAnalytics(affiliateId: string, chainId: number, range: PerpsAnalyticsRange, signal?: AbortSignal): Promise<PerpsAnalytics> {
  if (validateAffiliateId(affiliateId) || !Number.isSafeInteger(chainId) || chainId <= 0) throw new Error("Invalid affiliate analytics scope");
  const params = new URLSearchParams({ affiliateId, chainId: String(chainId), range });
  const response = await fetch(`/api/perps-affiliate-analytics?${params}`, { cache: "no-store", signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error("Affiliate analytics is unavailable");
  const data = record(await response.json());
  if (data.affiliateId !== affiliateId || data.chainId !== chainId || data.range !== range || !Number.isSafeInteger(data.referralCount) || Number(data.referralCount) < 0 || !Number.isSafeInteger(data.updatedAt) || Number(data.updatedAt) <= 0) throw new Error("Invalid analytics response");
  if (data.activity === null) throw new Error(Number(data.referralCount) > 1000 ? "Trading activity is not available for more than 1,000 linked wallets." : "Affiliate trading activity is temporarily unavailable.");
  const metrics = record(data.activity);
  if (!nonnegative(metrics.recordedVolume) || !nonnegative(metrics.volume24h)) throw new Error("Invalid analytics response");
  return { recordedVolume: metrics.recordedVolume, volume24h: metrics.volume24h, activity: validateActivity(metrics.activity), platform: null, snapshotAt: null, openInterest: null, firstTradeAt: null, updatedAt: Number(data.updatedAt) };
}
