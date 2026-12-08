import type { IncomingMessage, ServerResponse } from "node:http";
import { analyticsWindow, isAnalyticsRange } from "../../lib/analytics-range.js";
import { allowAnalyticsAttempt, analyticsReferrals, parseTraderScope } from "../../../server/perps-analytics-referrals.js";
import { MAX_ANALYTICS_REFERRALS } from "../../../server/perps-analytics-search.js";
import { traderBuckets } from "../../../server/trader-metric-query.js";
import { summarizeTraders } from "../../../server/trader-metrics.js";
import { sharedSnapshot } from "../../../server/shared-snapshot.js";
import type { AnalyticsRange } from "../../lib/analytics-range.js";

// Each refresh scans the lane's full trade history for first-trade dates; share it for a minute.
const summaries = sharedSnapshot<unknown>(60_000);

async function readTraderMetrics(scope: { partnerId: string; chainId: number; affiliateId: string | null }, range: AnalyticsRange) {
  const now = Date.now();
  const signal = AbortSignal.timeout(16_000);
  const { start, end } = analyticsWindow(range, now);
  const linked = scope.affiliateId ? await analyticsReferrals(scope.affiliateId, scope.chainId) : undefined;
  if (linked && linked.referrals.length > MAX_ANALYTICS_REFERRALS) throw new Error("Too many referrals");
  const { days, firsts } = await traderBuckets({ ...scope, referrals: linked?.referrals }, start, end, signal);
  return { ...summarizeTraders(start, end, days, firsts), indexedWalletCount: linked?.indexed ? linked.referrals.length : undefined };
}

export default async function perpsTraderMetrics(request: IncomingMessage, response: ServerResponse) {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "private, no-store");
  const reply = (status: number, data: unknown) => response.writeHead(status).end(JSON.stringify(data));
  if (request.method !== "GET") { response.setHeader("Allow", "GET"); return reply(405, { error: "Use GET." }); }
  if (!allowAnalyticsAttempt(request)) return reply(429, { error: "Too many requests." });
  const params = new URL(request.url ?? "/", "http://localhost").searchParams;
  const scope = parseTraderScope(params), range = params.get("range");
  if (!scope || params.getAll("range").length !== 1 || !range || !isAnalyticsRange(range)) return reply(400, { error: "Invalid workspace or period." });
  try {
    return reply(200, await summaries(JSON.stringify([scope.partnerId, scope.chainId, scope.affiliateId, range]), () => readTraderMetrics(scope, range)));
  } catch { return reply(503, { error: "Trader metrics are temporarily unavailable." }); }
}
