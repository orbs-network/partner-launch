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

test("affiliate activity is scoped to linked wallets, their link times, and the selected network", async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  try {
    const { buildAffiliateAnalyticsQuery, parseAffiliateAnalytics } = await vite.ssrLoadModule("/src/features/perps-analytics/affiliate-query.ts");
    const now = Date.parse("2026-11-30T12:00:00Z"), linkedAt = now - 100_000;
    const address = "0x1234567890123456789012345678901234567890";
    const query = buildAffiliateAnalyticsQuery(42161, [{ address, linkedAt }], now, "7d");
    assert.deepEqual(query.query.bool.filter[0], { term: { "partnerId.keyword": "global" } });
    assert.deepEqual(query.query.bool.filter[1], { term: { "chainId.keyword": "42161" } });
    const filter = query.query.bool.filter.at(-1).bool.should[0].bool.filter;
    assert.deepEqual(filter[0], { term: { "user.keyword": { value: address, case_insensitive: true } } });
    assert.deepEqual(filter[1], { range: { timestamp: { gte: linkedAt } } });
    assert.equal(query.aggs.activity.filter.range.timestamp.gte, now - 7 * 86_400_000);
    const result = { timed_out: false, _shards: { failed: 0 }, aggregations: { trades: { amount: { value: 12_000_000 }, day: { amount: { value: 1_000_000 } } }, activity: { doc_count: 5, trades: { doc_count: 3, amount: { value: 5_000_000 }, users: { value: 2 }, markets: { buckets: [{ key: "ETHUSDT", doc_count: 3, amount: { value: 5_000_000 }, users: { value: 2 } }] } }, deposits: { amount: { value: 4_000_000 } }, withdrawals: { amount: { value: 0 } }, liquidations: { doc_count: 1 } } } };
    const parsed = parseAffiliateAnalytics(result);
    assert.deepEqual([parsed.recordedVolume, parsed.volume24h, parsed.activity.volume, parsed.activity.trades, parsed.activity.traders, parsed.activity.deposits, parsed.activity.liquidations], [12, 1, 5, 3, 2, 4, 1]);
    assert.equal(parsed.activity.markets[0].symbol, "ETHUSDT");
    assert.throws(() => parseAffiliateAnalytics({ ...result, timed_out: true }), /Incomplete/);
    assert.throws(() => parseAffiliateAnalytics({ ...result, _shards: { failed: 1 } }), /Incomplete/);
  } finally { await vite.close(); }
});

test("affiliate analytics uses the verified referral creator and handles unavailable trading data", async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  const originalFetch = globalThis.fetch;
  try {
    const { perpsAffiliateAnalyticsHandler } = await vite.ssrLoadModule("/server/perps-affiliate-analytics.ts");
    const creator = "0x1111111111111111111111111111111111111111", user = "0x2222222222222222222222222222222222222222", linkedAt = Date.now() - 60_000;
    let referrals = [{ userAddress: user, linkedAt }], createdCode = "EXAMPLE", biUnavailable = false, biCalls = 0;
    globalThis.fetch = async (url, options = {}) => {
      const address = String(url);
      if (address.includes("/referrals/check/")) {
        assert.equal(options.headers["X-Partner-Chain-Key"], "global:42161");
        return Response.json({ valid: true, code: "EXAMPLE", partnerId: "global", creatorAddress: creator });
      }
      if (address.includes("/referrals/user/")) return Response.json({ createdCode: { code: createdCode }, referredUsers: referrals });
      assert.match(address, /orbs-perps2/); biCalls++;
      const query = JSON.parse(options.body);
      assert.deepEqual(query.query.bool.filter[1], { term: { "chainId.keyword": "42161" } });
      assert.equal(query.query.bool.filter.at(-1).bool.should[0].bool.filter[1].range.timestamp.gte, linkedAt);
      return biUnavailable ? new Response(null, { status: 503 }) : Response.json({ timed_out: false, _shards: { failed: 0 }, aggregations: { trades: { amount: { value: 12_000_000 }, day: { amount: { value: 1_000_000 } } }, activity: { doc_count: 3, trades: { doc_count: 3, amount: { value: 5_000_000 }, users: { value: 1 }, markets: { buckets: [] } }, deposits: { amount: { value: 0 } }, withdrawals: { amount: { value: 0 } }, liquidations: { doc_count: 0 } } } });
    };
    async function call(url = "/api/perps-affiliate-analytics?affiliateId=example&chainId=42161&range=7d") {
      let status, body;
      const response = { setHeader() {}, writeHead(value) { status = value; return this; }, end(value) { body = JSON.parse(value); } };
      await perpsAffiliateAnalyticsHandler({ method: "GET", url, headers: {}, socket: { remoteAddress: crypto.randomUUID() } }, response);
      return { status, body };
    }
    const result = await call();
    assert.equal(result.status, 200);
    assert.equal(result.body.referralCount, 1);
    assert.deepEqual([result.body.activity.recordedVolume, result.body.activity.volume24h, result.body.activity.activity.volume, result.body.activity.activity.trades, result.body.activity.activity.traders], [12, 1, 5, 3, 1]);
    biUnavailable = true;
    assert.equal((await call()).body.activity, null);
    createdCode = "OTHER";
    assert.equal((await call()).status, 503);
    createdCode = "EXAMPLE"; referrals = [];
    const calls = biCalls;
    assert.deepEqual((await call()).body.activity, { recordedVolume: 0, volume24h: 0, activity: { volume: 0, trades: 0, traders: 0, average: null, deposits: 0, withdrawals: 0, liquidations: 0, markets: [] } });
    assert.equal(biCalls, calls, "No global activity query when there are no referrals");
    assert.equal((await call("/api/perps-affiliate-analytics?affiliateId=example&chainId=42161&range=toString")).status, 400);
  } finally { globalThis.fetch = originalFetch; await vite.close(); }
});
