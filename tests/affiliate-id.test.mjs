import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

test("affiliate IDs derive from app names and keep suffixes within referral-code limits", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  try {
    const { affiliateIdCandidate, isAffiliateIdForName } = await vite.ssrLoadModule("/src/features/onboarding/affiliate-id.ts");
    assert.equal(affiliateIdCandidate("Uniswap", 0), "uniswap");
    assert.equal(affiliateIdCandidate("Uniswap", 1), "uniswap_1");
    assert.equal(affiliateIdCandidate("Café & Co", 2), "cafe_co_2");
    assert.equal(affiliateIdCandidate("a".repeat(50), 13), "a".repeat(27) + "_13");
    assert.equal(isAffiliateIdForName("Uniswap", "uniswap_1"), true);
    assert.equal(isAffiliateIdForName("Uniswap", "another"), false);
    assert.throws(() => affiliateIdCandidate("!!!", 0));
    assert.throws(() => affiliateIdCandidate("valid", -1));
  } finally { await vite.close(); }
});

test("availability endpoint checks saved affiliates and the global referral service", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  const originalFetch = globalThis.fetch;
  try {
    const { affiliateAvailabilityHandler } = await vite.ssrLoadModule("/server/affiliate-availability.ts");
    const checked = [];
    const database = { async query(_sql, [id]) { checked.push(id); return { rowCount: id === "uniswap" ? 1 : 0 }; } };
    globalThis.fetch = async url => Response.json({ valid: url.pathname.endsWith("UNISWAP_1"), code: url.pathname.split("/").pop(), partnerId: "global", ...(url.pathname.endsWith("UNISWAP_1") ? { creatorAddress: "0x0000000000000000000000000000000000000001" } : {}) });
    let status, body;
    const response = { setHeader() {}, writeHead(code) { status = code; return this; }, end(value) { body = JSON.parse(value); } };
    await affiliateAvailabilityHandler({ method: "GET", url: "/api/affiliate-availability?name=Uniswap", headers: {}, socket: { remoteAddress: "affiliate-test" } }, response, database);
    assert.equal(status, 200);
    assert.equal(body.affiliateId, "uniswap_2");
    assert.deepEqual(checked, ["uniswap", "uniswap_1", "uniswap_2"]);
  } finally { globalThis.fetch = originalFetch; await vite.close(); }
});

test("affiliate lookup tries suffixes and fails closed on referral service errors", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  try {
    const { findAvailableAffiliateId, isReferralCodeTaken } = await vite.ssrLoadModule("/server/affiliate-availability.ts");
    const checked = [];
    assert.equal(await findAvailableAffiliateId("Uniswap", async id => { checked.push(id); return id === "uniswap"; }), "uniswap_1");
    assert.deepEqual(checked, ["uniswap", "uniswap_1"]);
    const get = valid => async url => { assert.equal(url.searchParams.get("partnerId"), "global"); return Response.json({ valid, code: "UNISWAP", partnerId: "global", ...(valid ? { creatorAddress: "0x0000000000000000000000000000000000000001" } : {}) }); };
    assert.equal(await isReferralCodeTaken("uniswap", get(true)), true);
    assert.equal(await isReferralCodeTaken("uniswap", get(false)), false);
    await assert.rejects(isReferralCodeTaken("uniswap", async () => Response.json({ error: "offline" }, { status: 503 })));
    await assert.rejects(isReferralCodeTaken("uniswap", async () => Response.json({ valid: false })));
  } finally { await vite.close(); }
});

test("manual affiliate availability reports the exact requested ID without choosing a suffix", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  const originalFetch = globalThis.fetch;
  try {
    const { affiliateAvailabilityHandler } = await vite.ssrLoadModule("/server/affiliate-availability.ts");
    const database = { async query(_sql, [id]) { return { rowCount: id === "taken" ? 1 : 0 }; } };
    globalThis.fetch = async url => Response.json({ valid: false, code: url.pathname.split("/").pop(), partnerId: "global" });
    async function check(id) {
      let status, body;
      const response = { setHeader() {}, writeHead(value) { status = value; return this; }, end(value) { body = JSON.parse(value); } };
      await affiliateAvailabilityHandler({ method: "GET", url: `/api/affiliate-availability?id=${encodeURIComponent(id)}`, headers: {}, socket: { remoteAddress: crypto.randomUUID() } }, response, database);
      return { status, body };
    }
    assert.deepEqual(await check("taken"), { status: 200, body: { affiliateId: "taken", exists: true } });
    assert.deepEqual(await check("taken_1"), { status: 200, body: { affiliateId: "taken_1", exists: false } });
    assert.equal((await check("INVALID ID")).status, 400);
  } finally { globalThis.fetch = originalFetch; await vite.close(); }
});

test("editing a Perps affiliate ID preserves the exact input", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  try {
    const { createDexActions } = await vite.ssrLoadModule("/src/features/onboarding/state/dex-actions.ts");
    const { initialDraft } = await vite.ssrLoadModule("/src/features/onboarding/state/draft.ts");
    let state = { ...initialDraft, revision: 0 };
    const actions = createDexActions(value => { state = { ...state, ...value }; }, () => state);
    actions.setDexName("chosen__id");
    assert.equal(state.partnerName, "chosen__id");
    actions.setDexName("Invalid ID");
    assert.equal(state.partnerName, "Invalid ID");
  } finally { await vite.close(); }
});

test("CORS status probes the fixed Perps API and checks the exact website origin", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  try {
    const { isCorsOriginAllowed } = await vite.ssrLoadModule("/server/affiliate-availability.ts");
    const probe = allowed => async (url, options) => {
      assert.equal(url, "https://perps-api.orbs.network/api/v1/config");
      assert.equal(options.method, "OPTIONS");
      assert.equal(options.headers.Origin, "https://dex.example");
      return new Response(null, { status: 204, headers: allowed ? { "access-control-allow-origin": allowed } : {} });
    };
    assert.equal(await isCorsOriginAllowed("https://dex.example/app", probe("https://dex.example")), true);
    assert.equal(await isCorsOriginAllowed("https://dex.example/app", probe("*")), false);
    assert.equal(await isCorsOriginAllowed("https://dex.example/app", probe(null)), false);
    await assert.rejects(isCorsOriginAllowed("javascript:alert(1)", probe(null)));
    await assert.rejects(isCorsOriginAllowed("https://dex.example", async () => new Response(null, { status: 503 })));
  } finally { await vite.close(); }
});

test("affiliate status distinguishes pending, approved and active", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  const originalFetch = globalThis.fetch;
  try {
    const { fetchAffiliateStatus } = await vite.ssrLoadModule("/src/features/onboarding/affiliate-status.ts");
    for (const [registered, corsAllowed, expected] of [
      [false, false, { approved: false, active: false }],
      [true, false, { approved: true, active: false }],
      [true, true, { approved: true, active: true }],
    ]) {
      globalThis.fetch = async () => Response.json({ registered, corsAllowed });
      assert.deepEqual(await fetchAffiliateStatus("uniswap", "https://dex.example"), expected);
    }
  } finally { globalThis.fetch = originalFetch; await vite.close(); }
});

test("API affiliate status requires a registered ID and enabled network without a website", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  const originalFetch = globalThis.fetch;
  try {
    const { fetchApiAffiliateStatus } = await vite.ssrLoadModule("/src/features/onboarding/affiliate-status.ts");
    let response = { registered: true, enabledChainIds: [42161] };
    globalThis.fetch = async url => {
      const parsed = new URL(String(url), "http://localhost");
      assert.equal(parsed.searchParams.get("integration"), "api");
      assert.equal(parsed.searchParams.has("website"), false);
      return Response.json(response);
    };
    assert.deepEqual(await fetchApiAffiliateStatus("example", [42161]), { approved: true, active: true });
    assert.deepEqual(await fetchApiAffiliateStatus("example", [8453]), { approved: true, active: false });
    assert.deepEqual(await fetchApiAffiliateStatus("example", []), { approved: true, active: false });
    response = { registered: false, enabledChainIds: [42161] };
    assert.deepEqual(await fetchApiAffiliateStatus("example", [42161]), { approved: false, active: false });
    response = { registered: true, enabledChainIds: ["42161"] };
    await assert.rejects(fetchApiAffiliateStatus("example", [42161]));
  } finally { globalThis.fetch = originalFetch; await vite.close(); }
});

test("API status checks the global network without probing a CORS origin", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  const originalFetch = globalThis.fetch;
  try {
    const { affiliateStatusHandler } = await vite.ssrLoadModule("/server/affiliate-availability.ts");
    const urls = [];
    globalThis.fetch = async url => {
      urls.push(String(url));
      if (String(url).includes("/referrals/check/")) return Response.json({ valid: true, code: "EXAMPLE", partnerId: "global", creatorAddress: "0x1111111111111111111111111111111111111111" });
      if (String(url).includes("/partner-registry")) return Response.json({ schemaVersion: 1, lanes: [{ partnerId: "global", chainId: "42161", status: "enabled" }, { partnerId: "global", chainId: "8453", status: "disabled" }] });
      throw new Error("Unexpected CORS probe");
    };
    let status, body;
    const response = { setHeader() {}, writeHead(value) { status = value; return this; }, end(value) { body = JSON.parse(value); } };
    await affiliateStatusHandler({ method: "GET", url: "/api/affiliate-status?id=example&integration=api" }, response);
    assert.equal(status, 200);
    assert.equal(body.registered, true);
    assert.deepEqual(body.enabledChainIds, [42161]);
    assert.equal(urls.length, 2);
    await affiliateStatusHandler({ method: "GET", url: "/api/affiliate-status?id=example&integration=api&website=https%3A%2F%2Fdex.example" }, response);
    assert.equal(status, 400);
  } finally { globalThis.fetch = originalFetch; await vite.close(); }
});

test("affiliate and CORS checks run concurrently and only registered affiliates depend on CORS", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  const originalFetch = globalThis.fetch;
  try {
    const { affiliateStatusHandler } = await vite.ssrLoadModule("/server/affiliate-availability.ts");
    let resolveReferral;
    let corsStarted = false;
    globalThis.fetch = (url) => {
      if (String(url).includes("/referrals/check/")) return new Promise(resolve => { resolveReferral = resolve; });
      corsStarted = true;
      return Promise.resolve(new Response(null, { status: 204, headers: { "access-control-allow-origin": "https://dex.example" } }));
    };
    let status, body;
    const response = { setHeader() {}, writeHead(value) { status = value; return this; }, end(value) { body = JSON.parse(value); } };
    const request = { method: "GET", url: "/api/affiliate-status?id=example&website=https%3A%2F%2Fdex.example" };
    const pending = affiliateStatusHandler(request, response);
    assert.equal(corsStarted, true);
    resolveReferral(Response.json({ valid: true, code: "EXAMPLE", partnerId: "global", creatorAddress: "0x1111111111111111111111111111111111111111" }));
    await pending;
    assert.equal(status, 200);
    assert.equal(body.corsAllowed, true);
    globalThis.fetch = async url => String(url).includes("/referrals/check/")
      ? Response.json({ valid: false, code: "EXAMPLE", partnerId: "global" })
      : new Response(null, { status: 503 });
    await affiliateStatusHandler(request, response);
    assert.equal(status, 200);
    assert.equal(body.corsAllowed, false);
  } finally { globalThis.fetch = originalFetch; await vite.close(); }
});
