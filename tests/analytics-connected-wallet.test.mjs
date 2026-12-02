import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const address = "0x50015A452E644F5511fbeeac6B2aD2bf154E40E4";
const origin = "http://portal.example";
function request(body, requestOrigin = origin) {
  return { method: "POST", headers: { host: "portal.example", origin: requestOrigin }, socket: { remoteAddress: "127.0.0.1" }, body };
}
function response() {
  return { headers: {}, setHeader(key, value) { this.headers[key] = value; }, writeHead(status) { this.status = status; return this; }, end(body) { this.body = JSON.parse(body); return this; } };
}

test("Perps analytics checks connected addresses against the selected partner grant without a signature", async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  const originalFetch = globalThis.fetch;
  try {
    const { analyticsAccessHandler, analyticsStatsHandler } = await vite.ssrLoadModule("/server/analytics.ts");
    const calls = [];
    globalThis.fetch = async (input, options) => {
      const url = new URL(input); calls.push(url.pathname);
      if (url.pathname === "/api/v1/partner-registry") return Response.json({ schemaVersion: 1, lanes: [{ partnerId: "quickswap", chainId: "137", status: "enabled" }] });
      assert.equal(url.pathname, "/api/v1/partner-admin/check");
      assert.equal(url.searchParams.get("address"), address);
      assert.equal(options.headers.get("X-Partner-ID"), "quickswap");
      assert.equal(options.headers.get("Origin"), "https://www.qperps.exchange");
      return Response.json({ admin: true, partnerId: "quickswap", walletAddress: address });
    };
    const body = { address, workspace: { partnerId: "quickswap", chainIds: [137] } };
    const ok = response(); await analyticsAccessHandler(request(body), ok);
    assert.equal(ok.status, 200); assert.equal(ok.body.walletAddress, address);
    assert.deepEqual(calls, ["/api/v1/partner-registry", "/api/v1/partner-admin/check"]);
    const denied = response(); await analyticsAccessHandler(request(body, "https://elsewhere.example"), denied);
    assert.equal(denied.status, 403);
    const invalid = response(); await analyticsAccessHandler(request({ ...body, address: "invalid" }), invalid);
    assert.equal(invalid.status, 401);
    globalThis.fetch = async (input) => new URL(input).pathname.includes("partner-registry")
      ? Response.json({ schemaVersion: 1, lanes: [{ partnerId: "quickswap", chainId: "137", status: "enabled" }] })
      : Response.json({ admin: false });
    const notAdmin = response(); await analyticsAccessHandler(request(body), notAdmin);
    assert.equal(notAdmin.status, 403);
    const statsDenied = response();
    await analyticsStatsHandler(request(body), statsDenied);
    assert.equal(statsDenied.status, 401, "statistics must independently reject an unauthorized wallet");
    let adminCalled = false;
    globalThis.fetch = async input => {
      if (new URL(input).pathname.includes("partner-registry")) return Response.json({ schemaVersion: 1, lanes: [{ partnerId: "unknown", chainId: "137", status: "enabled" }] });
      adminCalled = true; throw new Error("unknown origin must not reach the grant check");
    };
    const unknown = response(); await analyticsAccessHandler(request({ address, workspace: { partnerId: "unknown", chainIds: [137], deployedOrigin: "https://attacker.example" } }), unknown);
    assert.equal(unknown.status, 404); assert.equal(adminCalled, false);
  } finally { globalThis.fetch = originalFetch; await vite.close(); }
});

test("signed login proofs expire on the client and server", async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  try {
    const { privateKeyToAccount } = await import("viem/accounts");
    const { createLoginMessage } = await vite.ssrLoadModule("/src/features/login/login-message.ts");
    const { verifyLoginSession } = await vite.ssrLoadModule("/src/features/login/login-session.ts");
    const { authenticateAnalyticsSession } = await vite.ssrLoadModule("/server/analytics-session.ts");
    const account = privateKeyToAccount(`0x${"3".repeat(64)}`);
    async function proof(age) {
      const fields = { address: account.address, origin, signedAt: new Date(Date.now() - age).toISOString(), nonce: crypto.randomUUID() };
      return { ...fields, version: 1, signature: await account.signMessage({ message: createLoginMessage(fields) }) };
    }
    const fresh = await proof(60_000), expired = await proof(13 * 60 * 60_000), future = await proof(-60_000);
    assert.equal(await verifyLoginSession(fresh), true);
    assert.ok(await authenticateAnalyticsSession(fresh, request({})));
    for (const value of [expired, future]) {
      assert.equal(await verifyLoginSession(value), false);
      assert.equal(await authenticateAnalyticsSession(value, request({})), undefined);
    }
  } finally { await vite.close(); }
});
