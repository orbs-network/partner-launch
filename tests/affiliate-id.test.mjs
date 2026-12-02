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
