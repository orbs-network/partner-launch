import type { AdminWorkspaceDetail } from "../src/features/admin/admin-workspace.js";
import { executedTrades } from "../src/features/perps-analytics/activity-query.js";
import { buildAffiliateAnalyticsQuery } from "../src/features/perps-analytics/affiliate-query.js";
import { record, count } from "../src/features/perps-analytics/history.js";
import { fetchSpotAnalytics } from "../src/features/spot-analytics/api.js";
import { fetchFeePage, summarizeFees } from "../src/features/spot-analytics/fill-fees.js";
import { loadReferrals } from "./perps-analytics-referrals.js";
import { MAX_ANALYTICS_REFERRALS, searchPerpsAnalytics } from "./perps-analytics-search.js";
import { sharedSnapshot } from "./shared-snapshot.js";

type Totals = { fees: number | null; volume: number | null };
const unavailable: Totals = { fees: null, volume: null };
const cached = sharedSnapshot<Totals>(5 * 60_000);

async function perpsTotals(w: AdminWorkspaceDetail, chainId: number): Promise<Totals> {
  const now = Date.now();
  let filters: unknown[];
  if (w.affiliateId && w.owner) {
    const refs = await loadReferrals(w.affiliateId, w.owner, chainId, now);
    if (!refs || refs.length > MAX_ANALYTICS_REFERRALS) return unavailable;
    if (!refs.length) return { fees: 0, volume: 0 };
    filters = buildAffiliateAnalyticsQuery(chainId, refs, now, "24h").query.bool.filter;
  } else {
    if (w.affiliateId || !w.partnerId || w.partnerId === "global") return unavailable;
    filters = [{ term: { "partnerId.keyword": w.partnerId } }, { term: { "chainId.keyword": String(chainId) } }];
  }
  const result = record(await searchPerpsAnalytics("orbs-perps2.*", {
    size: 0, track_total_hits: false, query: { bool: { filter: filters } },
    aggs: { trades: { filter: executedTrades, aggs: {
      volume: { sum: { field: "positionUsdMicros" } }, fees: { stats: { field: "feeMicros" } },
    } } },
  }));
  if (result.timed_out !== false || record(result._shards).failed !== 0) return unavailable;
  const trades = record(record(result.aggregations).trades), fees = record(trades.fees);
  return { volume: count(record(trades.volume).value) / 1e6,
    fees: count(fees.count) === count(trades.doc_count) ? count(fees.sum) / 1e6 : null };
}

async function spotTotals(w: AdminWorkspaceDetail): Promise<Totals> {
  if (!w.partnerId) return unavailable;
  const signal = AbortSignal.timeout(25_000);
  const { orders } = await fetchSpotAnalytics(w.partnerId, "all", signal);
  const eligible = orders.filter(order => order.mayHaveFills);
  const pages: Awaited<ReturnType<typeof fetchFeePage>>[] = [];
  const volumeByFill = new Map<string, number | null>();
  let offset = 0;
  while (offset < eligible.length) {
    const page = await fetchFeePage(eligible, offset, w.revenueWallet?.toLowerCase() ?? "", signal);
    if (page.failed) return unavailable;
    for (const fill of page.fills) volumeByFill.set(fill.id, fill.volumeUsd);
    pages.push(page);
    offset = page.nextOffset;
  }
  const totals = summarizeFees(pages);
  const amounts = [...volumeByFill.values()];
  return { fees: w.revenueWallet && totals.payoutCount === totals.pricedPayouts ? totals.payoutUsd : null,
    volume: amounts.every(value => value !== null) ? amounts.reduce((sum, value) => sum + value, 0) : null };
}

export function adminWorkspaceTotals(w: AdminWorkspaceDetail): Promise<Totals> {
  return cached(JSON.stringify([w.id, w.version, w.partnerId, w.affiliateId, w.chainIds, w.owner, w.revenueWallet]), async () => {
    if (w.reviewOnly) return unavailable;
    if (w.product === "spot") return spotTotals(w);
    if (!w.chainIds.length) return unavailable;
    const lanes = await Promise.all([...new Set(w.chainIds)].map(chain => perpsTotals(w, chain)));
    const sum = (metric: keyof Totals) => lanes.reduce<number | null>((total, lane) =>
      total === null || lane[metric] === null ? null : total + lane[metric], 0);
    return { fees: sum("fees"), volume: sum("volume") };
  }).catch(() => unavailable);
}
