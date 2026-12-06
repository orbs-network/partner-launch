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
