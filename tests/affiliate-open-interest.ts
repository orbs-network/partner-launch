import assert from "node:assert/strict";
import { loadAffiliateOpenInterest } from "../server/affiliate-open-interest";

const start = Date.UTC(2026, 10, 1);
const hour = 3_600_000;
const now = start + 5 * hour;
const range = "2026-11-01..2026-11-01";
const wallets = [
  { address: "0x1111111111111111111111111111111111111111", linkedAt: start + hour },
  { address: "0x2222222222222222222222222222222222222222", linkedAt: start + 2 * hour },
];
const values = [[null, null], [750_000, null], [125_000, 2_000_000], [0, 0], [600_000, null], [-1, 0]];
const original = globalThis.fetch;
let requests = 0;
try {
  globalThis.fetch = async (_url, init) => {
    requests++;
    const query = JSON.parse(String(init?.body));
    assert.deepEqual(query.query.bool.filter[1], { term: { "chainId.keyword": "42161" } });
    const walletAgg = query.aggs.periods.aggs.wallets;
    assert.deepEqual(walletAgg.aggs.latest.top_metrics.sort, { timestamp: "desc" });
    assert.deepEqual(walletAgg.filters.filters, wallets.map(({ address, linkedAt }) => ({ bool: { filter: [
      { term: { "user.keyword": { value: address, case_insensitive: true } } },
      { range: { timestamp: { gte: linkedAt } } },
    ] } })));
    return Response.json({ timed_out: false, _shards: { failed: 0 }, aggregations: { periods: {
      buckets: values.map((amounts, i) => ({ key: start + i * hour, wallets: { buckets: amounts.map(amount => ({
        latest: { top: amount === null ? [] : [{ metrics: { totalPositionUsdNotionalMicros: amount } }] },
      })) } })),
    } } });
  };
  assert.deepEqual((await loadAffiliateOpenInterest(42161, wallets, now, range)).map(point => point.value), [0, 0.75, 2.125, 0, null, null]);
  assert.deepEqual((await loadAffiliateOpenInterest(42161, [], now, range)).map(point => point.value), Array(6).fill(0));
  assert.equal(requests, 1);
  console.log("Open interest respects referral start times, sums latest wallet snapshots, and preserves zeroes and gaps.");
} finally { globalThis.fetch = original; }

const { laneTokenInterest } = await import("../server/lane-token-interest");
const lane = { partnerId: "global", chainId: "42161", partnerChainKey: "global:42161" };
const positions = Array.from({ length: 1001 }, (_, index) => ({
  positions: index === 5 || index === 1000 ? [{ symbol: "BTCUSDT", positionAmt: index === 5 ? "-1.5" : "0.5" }] : [],
}));
let bulkReads = 0;
try {
  globalThis.fetch = async url => {
    bulkReads++;
    return Response.json(String(url).endsWith("/state/head") ? { ...lane, users: positions } : { prices: [{ symbol: "BTCUSDT", priceDecimal: "50000" }] });
  };
  assert.equal((await laneTokenInterest("global", 42161, new AbortController().signal))[0].usd, 100_000);
  assert.equal(bulkReads, 2);
  const markets = ["binance", "hyperliquid"].map(venue => ({ venue, symbol: "BTCUSDT", venueSymbol: "BTC" }));
  globalThis.fetch = async url => Response.json(String(url).endsWith("/state/head")
    ? { ...lane, schemaVersion: 2, multiVenueState: { aggregates: markets.map(market => ({ market, grossQuantity: "1.25" })) } }
    : { markets: markets.map((market, i) => ({ market, status: "fresh", markPrice: i ? "10" : "6" })) });
  assert.equal((await laneTokenInterest("global", 42161, new AbortController().signal))[0].usd, 20);
} finally { globalThis.fetch = original; }
console.log("Current lane interest uses two bulk reads for 1,001 traders and prices each venue separately.");
