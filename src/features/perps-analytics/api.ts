import { API_TIMEOUT_MS } from "../../config/api-timeout.js";
import { withTimeout } from "../../lib/abort-signal.js";
import { activityQuery, executedTrades } from "./activity-query";
import type { PerpsAnalyticsRange } from "./range";
import { parseActivity, parsePlatform, type Activity, type Platform } from "./analytics-details";

export const ANALYTICS_BI_URL = "https://api.bi.orbs.network/orbs-perps2.*/_search";

export interface PerpsAnalytics {
  recordedVolume: number | null;
  volume24h: number | null;
  openInterest: number | null;
  firstTradeAt: string | null;
  snapshotAt: string | null;
  updatedAt: number;
  activity: Activity;
  platform: Platform | null;
}

export function buildAnalyticsQuery(partnerId: string, chainId: number, now: number, range: PerpsAnalyticsRange = "30d") {
  return {
    size: 0,
    track_total_hits: false,
    timeout: `${API_TIMEOUT_MS}ms`,
    query: { bool: { filter: [
      { term: { "partnerId.keyword": partnerId } },
      { term: { "chainId.keyword": String(chainId) } },
      { range: { timestamp: { lte: now } } },
    ] } },
    aggs: {
      trades: {
        filter: executedTrades,
        aggs: {
          amount: { sum: { field: "positionUsdMicros" } },
          first: { min: { field: "timestamp" } },
          day: {
            filter: { range: { timestamp: { gte: now - 86_400_000, lte: now } } },
            aggs: { amount: { sum: { field: "positionUsdMicros" } } },
          },
        },
      },
      activity: activityQuery(now, range),
      snapshot: {
        filter: { bool: { filter: [
          { term: { "eventType.keyword": "platform_summary" } },
          { term: { "status.keyword": "snapshot" } },
        ] } },
        aggs: { lanes: {
          multi_terms: { terms: [{ field: "partnerId.keyword" }, { field: "chainId.keyword" }], size: 1000 },
          aggs: { latest: { top_hits: {
          size: 1,
          sort: [{ timestamp: "desc" }],
          _source: ["timestamp", "grossOpenInterestMicros", "userCount", "activeUserCount", "openPositionCount", "totalEquityMicros", "availableBalanceMicros", "marginUsedMicros"],
        } } },
        } },
      },
    },
  };
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid analytics response");
  return value as Record<string, unknown>;
}

function count(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new Error("Invalid analytics count");
  return value;
}

function amount(value: unknown): number {
  // BI stores integer micro-dollars. Refuse invalid or imprecise inputs.
  return count(value) / 1_000_000;
}

function date(value: unknown): string {
  if ((typeof value !== "string" && typeof value !== "number") || !Number.isFinite(new Date(value).getTime())) {
    throw new Error("Invalid analytics date");
  }
  return new Date(value).toISOString();
}

export function parseAnalyticsResponse(value: unknown, now: number): PerpsAnalytics {
  const response = object(value);
  if (response.timed_out !== false || count(object(response._shards).failed) !== 0) {
    throw new Error("Incomplete analytics response");
  }
  const aggs = object(response.aggregations);
  const trades = object(aggs.trades);
  const hasTrades = count(trades.doc_count) > 0;
  const snapshot = object(aggs.snapshot);
  const lanes = object(snapshot.lanes);
  if (count(lanes.sum_other_doc_count) !== 0 || count(lanes.doc_count_error_upper_bound) !== 0) {
    throw new Error("Incomplete analytics chain coverage");
  }
  if (!Array.isArray(lanes.buckets)) throw new Error("Invalid analytics snapshots");
  let totalMicros = 0;
  let complete = lanes.buckets.length > 0;
  let snapshotAt: string | null = null;
  let platform: Platform | null = null;
  for (const lane of lanes.buckets) {
    const hits = object(object(object(lane).latest).hits).hits;
    if (!Array.isArray(hits) || hits.length !== 1) throw new Error("Invalid analytics snapshot");
    const source = object(object(hits[0])._source);
    platform = parsePlatform(source);
    const timestamp = date(source.timestamp);
    if (Date.parse(timestamp) > now) throw new Error("Invalid analytics snapshot date");
    // Show the oldest contributing snapshot so stale lanes cannot look fresh.
    if (!snapshotAt || timestamp < snapshotAt) snapshotAt = timestamp;
    if (source.grossOpenInterestMicros == null) complete = false;
    else totalMicros = count(totalMicros + count(source.grossOpenInterestMicros));
  }
  return {
    recordedVolume: hasTrades ? amount(object(trades.amount).value) : null,
    volume24h: hasTrades ? amount(object(object(trades.day).amount).value) : null,
    firstTradeAt: hasTrades ? date(object(trades.first).value) : null,
    openInterest: complete ? amount(totalMicros) : null,
    snapshotAt,
    updatedAt: now,
    activity: parseActivity(aggs.activity),
    platform,
  };
}

export async function fetchPerpsAnalytics(partnerId: string, chainId: number, signal?: AbortSignal, range: PerpsAnalyticsRange = "30d"): Promise<PerpsAnalytics> {
  if (!/^(?:[a-z0-9-]{1,64}|QuickSwap1)$/.test(partnerId) || !Number.isSafeInteger(chainId) || chainId <= 0) throw new Error("Invalid analytics scope");
  const now = Date.now();
  const response = await fetch(ANALYTICS_BI_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal: withTimeout(signal),
    body: JSON.stringify(buildAnalyticsQuery(partnerId, chainId, now, range)),
  });
  if (!response.ok) throw new Error("Analytics service is unavailable");
  return parseAnalyticsResponse(await response.json(), now);
}
