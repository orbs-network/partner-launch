import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const adapter = "0x1111111111111111111111111111111111111111";
const older = "0x2222222222222222222222222222222222222222";
const chain = 137;
const recent = new Date().toISOString();
const entry = (hash, id, status = "completed") => ({ hash, timestamp: recent, exchangeAdapter: adapter,
  order: { witness: { chainId: id } }, metadata: { status }, totalUSDAmount: "15.25" });

test("Spot analytics scopes current and old adapters, merges both services, and deduplicates by chain and hash", async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  const originalFetch = globalThis.fetch;
  try {
    const { fetchSpotAnalytics, SpotAnalyticsError } = await vite.ssrLoadModule("/src/features/spot-analytics/api.ts");
    const controller = new AbortController();
    globalThis.fetch = async (input, options) => {
      assert.equal(options.signal, controller.signal);
      const url = new URL(input);
      if (url.hostname === "raw.githubusercontent.com") return Response.json({ "*": {}, "137": { dex: { testApp: { adapter } } } });
      if (url.pathname === "/status") return Response.json({ chains: [{ chainId: chain, exchanges: [{ name: "testApp-old-1", address: older }] }] });
      assert.equal(url.pathname, "/orders");
      assert.equal(url.searchParams.get("view"), "list");
      assert.equal(url.searchParams.get("limit"), "100");
      assert.equal(url.searchParams.get("page"), "1");
      if (url.searchParams.get("exchange") === older) return Response.json({ orders: [] });
      return Response.json({ orders: url.hostname.includes("-v2") ? [entry("one", 137), entry("not-mapped", 1)] : [entry("one", 137, "failed"), entry("two", 137)] });
    };
    const data = await fetchSpotAnalytics("testApp", 30, controller.signal);
    assert.equal(data.orders.length, 2);
    const dayData = await fetchSpotAnalytics("testApp", 1, controller.signal);
    assert.equal(dayData.orders.length, 2);
    assert.equal(data.orders.find(order => order.hash === "one").status, "completed");
    assert.equal(data.orders[0].orderValueUsd, 15.25);
    await assert.rejects(fetchSpotAnalytics("testApp,other", 30, controller.signal), SpotAnalyticsError);
    globalThis.fetch = async () => Response.json({ error: "unavailable" }, { status: 500 });
    await assert.rejects(fetchSpotAnalytics("testApp", 30, controller.signal), /unavailable/);
  } finally {
    globalThis.fetch = originalFetch;
    await vite.close();
  }
});

test("Spot status breakdown matches terminal and open outcomes without losing orders", async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  try {
    const { spotOrderStatus, countSpotStatuses } = await vite.ssrLoadModule("/src/features/spot-analytics/order-status.ts");
    assert.equal(spotOrderStatus({ status: "eligible", displayStatus: "ERROR" }), "open");
    assert.equal(spotOrderStatus({ status: "pending", displayStatus: "CANCELLED" }), "cancelled");
    assert.equal(spotOrderStatus({ status: "other", displayStatus: "SUCCEEDED" }), "completed");
    const orders = ["pending", "eligible", "completed", "partially_completed", "cancelled", "expired", "failed", "unexpected"].map(status => ({ status }));
    const counts = countSpotStatuses(orders);
    assert.deepEqual(counts, { open: 2, completed: 1, partial: 1, cancelled: 1, expired: 1, failed: 1, other: 1 });
    assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), orders.length);
  } finally { await vite.close(); }
});

test("Spot analytics reuses its catalog and limits concurrent adapter requests", async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  const originalFetch = globalThis.fetch;
  try {
    const { fetchSpotAnalytics } = await vite.ssrLoadModule("/src/features/spot-analytics/api.ts");
    const addresses = Array.from({ length: 4 }, (_, i) => `0x${String(i + 1).padStart(40, "0")}`);
    let catalogs = 0, active = 0, maxActive = 0;
    globalThis.fetch = async input => {
      const url = new URL(input);
      if (url.hostname === "raw.githubusercontent.com") { catalogs++; return Response.json({ "*": {}, "137": { dex: { cacheTest: { adapter: addresses[0] } } } }); }
      if (url.pathname === "/status") { catalogs++; return Response.json({ chains: [{ chainId: 137, exchanges: addresses.slice(1).map((address, i) => ({ name: `cacheTest-old-${i + 1}`, address })) }] }); }
      active++; maxActive = Math.max(maxActive, active);
      await new Promise(resolve => setTimeout(resolve, 10));
      active--;
      return Response.json({ orders: [] });
    };
    const signal = new AbortController().signal;
    await fetchSpotAnalytics("cacheTest", 1, signal);
    assert.equal(catalogs, 3);
    assert.ok(maxActive > 2 && maxActive <= 4, `expected bounded parallel requests, got ${maxActive}`);
    await fetchSpotAnalytics("cacheTest", 7, signal);
    assert.equal(catalogs, 3, "range changes should reuse the fresh catalog");
    const aborted = new AbortController(); aborted.abort();
    await assert.rejects(fetchSpotAnalytics("cacheTest", 7, aborted.signal));
  } finally { globalThis.fetch = originalFetch; await vite.close(); }
});

test("Spot configuration coalesces requests and does not cache failures", async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  const originalFetch = globalThis.fetch;
  try {
    const { fetchSpotConfigDexKeys } = await vite.ssrLoadModule("/server/spot-config-status.ts");
    let count = 0;
    globalThis.fetch = async () => { count++; return new Response(null, { status: 503 }); };
    await assert.rejects(fetchSpotConfigDexKeys());
    globalThis.fetch = async () => { count++; await new Promise(resolve => setTimeout(resolve, 10)); return Response.json({ "*": { dex: { alpha: { type: "x", adapter, fee: older } } } }); };
    const [first, second] = await Promise.all([fetchSpotConfigDexKeys(), fetchSpotConfigDexKeys()]);
    assert.deepEqual(first, ["alpha"]); assert.deepEqual(second, ["alpha"]); assert.equal(count, 2);
    first.push("mutated");
    assert.deepEqual(await fetchSpotConfigDexKeys(), ["alpha"]);
    assert.equal(count, 2);
  } finally { globalThis.fetch = originalFetch; await vite.close(); }
});

test("invalid timestamps do not prevent an otherwise ordered history from stopping", async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  const originalFetch = globalThis.fetch;
  try {
    const { fetchSpotAnalytics } = await vite.ssrLoadModule("/src/features/spot-analytics/api.ts");
    let pages = 0;
    globalThis.fetch = async input => {
      const url = new URL(input);
      if (url.hostname === "raw.githubusercontent.com") return Response.json({ "*": {}, "137": { dex: { pagingTest: { adapter } } } });
      if (url.pathname === "/status") return Response.json({ chains: [] });
      pages++;
      assert.equal(url.searchParams.get("page"), "1");
      const old = new Date(Date.now() - 10 * 86_400_000).toISOString();
      return Response.json({ orders: Array.from({ length: 100 }, (_, i) => ({ ...entry(String(i), 137), timestamp: i === 0 ? "invalid" : old })) });
    };
    const data = await fetchSpotAnalytics("pagingTest", 1, new AbortController().signal);
    assert.equal(data.orders.length, 0);
    assert.equal(pages, 2);
  } finally { globalThis.fetch = originalFetch; await vite.close(); }
});
