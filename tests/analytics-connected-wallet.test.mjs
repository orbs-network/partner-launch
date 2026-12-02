import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { newDb } from "pg-mem";
import { privateKeyToAccount } from "viem/accounts";

const account = privateKeyToAccount(`0x${"3".repeat(64)}`);
const address = account.address;
const origin = "http://portal.example";
function request(body, requestOrigin = origin) {
  return { method: "POST", headers: { host: "portal.example", origin: requestOrigin }, socket: { remoteAddress: "127.0.0.1" }, body };
}
function response() {
  return { headers: {}, setHeader(key, value) { this.headers[key] = value; }, writeHead(status) { this.status = status; return this; }, end(body) { this.body = JSON.parse(body); return this; } };
}

test("Perps analytics requires a verified wallet and checks the selected partner grant", async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  const originalFetch = globalThis.fetch;
  const memory = newDb();
  memory.public.none("CREATE TABLE portal_sessions (token_hash text, wallet_address text, kind text, expires_at timestamptz)");
  memory.public.none("CREATE TABLE portal_used_proofs (nonce uuid primary key, used_at timestamptz default now())");
  const { Pool } = memory.adapters.createPg();
  const database = new Pool();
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
    const unsigned = response(); await analyticsAccessHandler(request(body), unsigned, database);
    assert.equal(unsigned.status, 401);
    const { createLoginMessage } = await vite.ssrLoadModule("/src/features/login/login-message.ts");
    const fields = { address, origin, signedAt: new Date().toISOString(), nonce: crypto.randomUUID() };
    const session = { ...fields, version: 1, signature: await account.signMessage({ message: createLoginMessage(fields) }) };
    const signedBody = { ...body, session };
    const ok = response(); await analyticsAccessHandler(request(signedBody), ok, database);
    const cookie = ok.headers["Set-Cookie"][0].split(";")[0];
    const authenticated = value => { const req = request(value); req.headers.cookie = cookie; return req; };
    assert.equal(ok.status, 200); assert.equal(ok.body.walletAddress, address);
    assert.deepEqual(calls, ["/api/v1/partner-registry", "/api/v1/partner-admin/check"]);
    const denied = response(); await analyticsAccessHandler(request(signedBody, "https://elsewhere.example"), denied, database);
    assert.equal(denied.status, 403);
    const invalid = response(); await analyticsAccessHandler(request({ ...body, address: "invalid" }), invalid, database);
    assert.equal(invalid.status, 401);
    globalThis.fetch = async (input) => new URL(input).pathname.includes("partner-registry")
      ? Response.json({ schemaVersion: 1, lanes: [{ partnerId: "quickswap", chainId: "137", status: "enabled" }] })
      : Response.json({ admin: false });
    const notAdmin = response(); await analyticsAccessHandler(authenticated(signedBody), notAdmin, database);
    assert.equal(notAdmin.status, 403);
    const statsDenied = response();
    await analyticsStatsHandler(authenticated(signedBody), statsDenied, database);
    assert.equal(statsDenied.status, 401, "statistics must independently reject an unauthorized wallet");
    let adminCalled = false;
    globalThis.fetch = async input => {
      if (new URL(input).pathname.includes("partner-registry")) return Response.json({ schemaVersion: 1, lanes: [{ partnerId: "unknown", chainId: "137", status: "enabled" }] });
      adminCalled = true; throw new Error("unknown origin must not reach the grant check");
    };
    const unknown = response(); await analyticsAccessHandler(authenticated({ session, workspace: { partnerId: "unknown", chainIds: [137], deployedOrigin: "https://attacker.example" } }), unknown, database);
    assert.equal(unknown.status, 404); assert.equal(adminCalled, false);
  } finally { globalThis.fetch = originalFetch; await database.end(); await vite.close(); }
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
    assert.equal(await verifyLoginSession(fresh, {}), true);
    assert.ok(await authenticateAnalyticsSession(fresh, request({})));
    for (const value of [expired, future]) {
      assert.equal(await verifyLoginSession(value, {}), false);
      assert.equal(await authenticateAnalyticsSession(value, request({})), undefined);
    }
  } finally { await vite.close(); }
});

test("contract wallet signatures use chain-aware verification and fail closed", async () => {
  const { createServer: createHttpServer } = await import("node:http");
  let valid = true;
  const rpc = createHttpServer((req, res) => {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", () => {
      const call = JSON.parse(body);
      const result = call.method === "eth_chainId" ? "0xa4b1" : `0x${(valid ? "1" : "0").padStart(64, "0")}`;
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: call.id, result }));
    });
  });
  await new Promise(resolve => rpc.listen(0, "127.0.0.1", resolve));
  const previous = process.env.RPC_URL;
  process.env.RPC_URL = `http://127.0.0.1:${rpc.address().port}`;
  const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  try {
    const { verifyWalletMessage } = await vite.ssrLoadModule("/server/verify-wallet-signature.ts");
    const contract = "0x1111111111111111111111111111111111111111";
    assert.equal(await verifyWalletMessage(contract, "contract signature", "0x1234", 42161), true);
    valid = false;
    assert.equal(await verifyWalletMessage(contract, "contract signature", "0x1234", 42161), false);
  } finally {
    if (previous === undefined) delete process.env.RPC_URL; else process.env.RPC_URL = previous;
    await vite.close();
    await new Promise(resolve => rpc.close(resolve));
  }
});
