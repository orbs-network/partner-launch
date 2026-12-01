import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

test("public Perps metrics stay scoped to the selected partner and network and reject incomplete data", async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  const originalFetch = globalThis.fetch;
  try {
    const { buildAnalyticsQuery, parseAnalyticsResponse, fetchPerpsAnalytics } = await vite.ssrLoadModule("/src/features/perps-analytics/api.ts");
    const now = Date.parse("2026-11-30T12:00:00Z");
    const query = buildAnalyticsQuery("global", 42161, now);
    assert.equal(query.size, 0);
    assert.deepEqual(query.query.bool.filter.slice(0, 2), [
      { term: { "partnerId.keyword": "global" } },
      { term: { "chainId.keyword": "42161" } },
    ]);
    assert.deepEqual(query.aggs.trades.aggs.day.filter.range.timestamp, { gte: now - 86_400_000, lte: now });
    for (const [range, days] of [["24h", 1], ["7d", 7], ["30d", 30], ["90d", 90]]) {
      const ranged = buildAnalyticsQuery("global", 42161, now, range);
      assert.deepEqual(ranged.aggs.activity.filter.range.timestamp, { gte: now - days * 86_400_000, lte: now });
      assert.deepEqual(ranged.aggs.trades.aggs.day.filter.range.timestamp, query.aggs.trades.aggs.day.filter.range.timestamp);
    }
    const empty = { timed_out: false, _shards: { failed: 0 }, aggregations: { activity: { doc_count: 0 }, trades: { doc_count: 0 }, snapshot: { lanes: { sum_other_doc_count: 0, doc_count_error_upper_bound: 0, buckets: [] } } } };
    const noData = parseAnalyticsResponse(empty, now);
    assert.deepEqual([noData.recordedVolume, noData.volume24h, noData.openInterest], [null, null, null]);
    const populated = structuredClone(empty);
    populated.aggregations.activity = { doc_count: 5, trades: { doc_count: 2, amount: { value: 12_000_000 }, users: { value: 1 }, markets: { buckets: [{ key: "ETHUSDT", doc_count: 2, amount: { value: 12_000_000 }, users: { value: 1 } }] } }, deposits: { amount: { value: 4_000_000 } }, withdrawals: { amount: { value: 0 } }, liquidations: { doc_count: 1 } };
    populated.aggregations.trades = { doc_count: 2, amount: { value: 12_000_000 }, first: { value: now - 1000 }, day: { amount: { value: 0 } } };
    populated.aggregations.snapshot.lanes.buckets = [{ latest: { hits: { hits: [{ _source: { timestamp: now - 1000, grossOpenInterestMicros: 5_000_000 } }] } } }];
    const data = parseAnalyticsResponse(populated, now);
    assert.deepEqual([data.recordedVolume, data.volume24h, data.openInterest], [12, 0, 5]);
    assert.deepEqual([data.activity.volume, data.activity.trades, data.activity.traders, data.activity.average, data.activity.deposits], [12, 2, 1, 6, 4]);
    assert.equal(data.activity.markets[0].symbol, "ETHUSDT");
    assert.equal(data.platform.accounts, null);
    assert.deepEqual([noData.activity.volume, noData.activity.trades, noData.activity.average, noData.activity.markets], [0, 0, null, []]);
    assert.throws(() => parseAnalyticsResponse({ ...populated, aggregations: { ...populated.aggregations, activity: { ...populated.aggregations.activity, trades: { ...populated.aggregations.activity.trades, doc_count: -1 } } } }, now), /Invalid/);
    assert.throws(() => parseAnalyticsResponse({ ...populated, timed_out: true }, now), /Incomplete/);
    globalThis.fetch = async (url, options) => {
      assert.equal(url, "https://api.bi.orbs.network/orbs-perps2.*/_search");
      assert.equal(options.credentials, "omit");
      assert.deepEqual(JSON.parse(options.body).query.bool.filter[1], { term: { "chainId.keyword": "42161" } });
      return Response.json(empty);
    };
    await fetchPerpsAnalytics("global", 42161, undefined, "7d");
    await assert.rejects(fetchPerpsAnalytics("global,other", 42161), /Invalid analytics scope/);
  } finally { globalThis.fetch = originalFetch; await vite.close(); }
});
