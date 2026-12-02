import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { createConfig, createConnector, http } from "wagmi";
import { connect } from "wagmi/actions";
import { arbitrum } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";
import { recoverTypedDataAddress } from "viem";

test("affiliate creation enables trading first and reuses a confirmed enablement on retry", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  const originalFetch = globalThis.fetch;
  try {
    const { createWorkspaceAffiliate, referralTypedData, tradingTypedData } = await vite.ssrLoadModule("/src/features/onboarding/perps-affiliate.ts");
    const account = privateKeyToAccount(`0x${"1".repeat(64)}`);
    const chainId = arbitrum.id, rollup = "0x2222222222222222222222222222222222222222";
    const provider = { request: async ({ method, params }) => {
      if (method === "eth_chainId") return `0x${chainId.toString(16)}`;
      if (method === "eth_accounts" || method === "eth_requestAccounts") return [account.address];
      if (method === "eth_signTypedData_v4") { const data = JSON.parse(params[1]); delete data.types.EIP712Domain; data.domain.chainId = BigInt(data.domain.chainId); return account.signTypedData(data); }
      throw new Error(`Unexpected wallet method ${method}`);
    } };
    const connector = createConnector(() => ({ id: "test", name: "Test", type: "test", async connect() { return { accounts: [account.address], chainId }; }, async disconnect() {}, async getAccounts() { return [account.address]; }, async getChainId() { return chainId; }, async getProvider() { return provider; }, async isAuthorized() { return true; }, onAccountsChanged() {}, onChainChanged() {}, onDisconnect() {} }));
    const config = createConfig({ chains: [arbitrum], connectors: [connector], transports: { [chainId]: http() } });
    await connect(config, { connector: config.connectors[0] });
    const calls = [];
    globalThis.fetch = async (_url, options) => { calls.push(JSON.parse(options.body)); return Response.json({ success: true }); };
    const steps = [];
    let enabled = false;
    const proof = await createWorkspaceAffiliate({ config, chainId, payer: account.address, affiliateId: "example_1", rollup, assertCurrent() {}, onProgress(step) { steps.push(step); }, onTradingEnabled() { enabled = true; } });
    assert.deepEqual(calls.map(call => call.action), ["login", "create"]);
    assert.equal(enabled, true);
    assert.equal(calls[1].code, "EXAMPLE_1");
    assert.deepEqual(proof, { kind: "affiliate", timestamp: calls[1].timestamp, signature: calls[1].signature });
    assert.equal((await recoverTypedDataAddress({ ...tradingTypedData(chainId, rollup, account.address, calls[0].sessionPublicKey, calls[0].sessionExpiresAt, calls[0].timestamp), signature: calls[0].signature })).toLowerCase(), account.address.toLowerCase());
    assert.equal((await recoverTypedDataAddress({ ...referralTypedData(chainId, rollup, account.address, calls[1].code, calls[1].timestamp), signature: calls[1].signature })).toLowerCase(), account.address.toLowerCase());
    assert.deepEqual(steps, ["trading-sign", "trading-submit", "affiliate-sign", "affiliate-submit"]);
    calls.length = 0;
    await createWorkspaceAffiliate({ config, chainId, payer: account.address, affiliateId: "example_1", rollup, assertCurrent() {}, onProgress() {}, tradingEnabled: true });
    assert.deepEqual(calls.map(call => call.action), ["create"]);
    calls.length = 0;
    globalThis.fetch = async (_url, options) => { calls.push(JSON.parse(options.body)); return Response.json({ error: "Unavailable" }, { status: 503 }); };
    await assert.rejects(createWorkspaceAffiliate({ config, chainId, payer: account.address, affiliateId: "example_1", rollup, assertCurrent() {}, onProgress() {} }));
    assert.deepEqual(calls.map(call => call.action), ["login"]);
  } finally { globalThis.fetch = originalFetch; await vite.close(); }
});

test("affiliate proxy binds requests to the global network and rejects unsafe inputs", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  const originalFetch = globalThis.fetch;
  try {
    const { perpsReferralHandler } = await vite.ssrLoadModule("/server/perps-referral.ts");
    const { checkAffiliateAvailability } = await vite.ssrLoadModule("/src/features/onboarding/perps-affiliate.ts");
    const wallet = "0x1111111111111111111111111111111111111111";
    const signature = `0x${"a".repeat(130)}`;
    const calls = [];
    globalThis.fetch = async (url, options = {}) => {
      calls.push({ url: String(url), options });
      assert.equal(options.headers["X-Partner-Chain-Key"], "global:42161");
      if (String(url).includes("referrals/check")) return Response.json({ valid: false, code: "EXAMPLE", partnerId: "global" });
      if (String(url).includes("referrals/user")) return Response.json({ referredUsers: [] });
      if (String(url).endsWith("referrals/code")) return Response.json({ code: "TRADING_NOT_ENABLED", error: "Enable trading" }, { status: 403 });
      throw new Error("Unexpected request");
    };
    async function invoke(method, url, body, origin = "http://localhost:5173") {
      let status, payload;
      const res = { setHeader() {}, writeHead(value) { status = value; return this; }, end(value) { payload = JSON.parse(value); } };
      await perpsReferralHandler({ method, url, body, headers: { host: "localhost:5173", origin, "content-type": "application/json" }, socket: { remoteAddress: `test-${crypto.randomUUID()}` } }, res);
      return { status, payload };
    }
    const get = await invoke("GET", `/api/perps-referral?chainId=42161&address=${wallet}&code=example`);
    assert.deepEqual(get, { status: 200, payload: { registered: false } });
    const beforeUserLookup = calls.length;
    const userOnly = await invoke("GET", `/api/perps-referral?chainId=42161&address=${wallet}`);
    assert.deepEqual(userOnly, { status: 200, payload: {} });
    assert.equal(calls.length - beforeUserLookup, 1);
    assert.match(calls.at(-1).url, /referrals\/user/);
    const request = { action: "create", chainId: "42161", address: wallet, code: "EXAMPLE", timestamp: Date.now(), signature };
    assert.equal((await invoke("POST", "/api/perps-referral", request, "https://untrusted.example")).status, 403);
    assert.equal((await invoke("POST", "/api/perps-referral", { ...request, timestamp: Date.now() - 360_000 })).status, 400);
    const result = await invoke("POST", "/api/perps-referral", request);
    assert.equal(result.status, 403);
    assert.equal(result.payload.code, "TRADING_NOT_ENABLED");
    assert.deepEqual(JSON.parse(calls.at(-1).options.body), { user: wallet, partnerId: "global", code: "EXAMPLE", timestamp: request.timestamp, signature });
    globalThis.fetch = async () => Response.json({ code: "EXAMPLE", partnerId: "global", creatorAddress: wallet });
    assert.equal((await invoke("POST", "/api/perps-referral", request)).status, 200);
    globalThis.fetch = async () => Response.json({ code: "EXAMPLE", partnerId: "other", creatorAddress: wallet });
    assert.equal((await invoke("POST", "/api/perps-referral", request)).status, 503);
    globalThis.fetch = async () => Response.json({ registered: true, creatorAddress: "0x2222222222222222222222222222222222222222" });
    await assert.rejects(checkAffiliateAvailability(42161, wallet, "example"), /no longer available/);
    globalThis.fetch = async () => Response.json({ registered: false, createdCode: "OTHER" });
    await assert.rejects(checkAffiliateAvailability(42161, wallet, "example"), /already has affiliate ID/);
    globalThis.fetch = async () => Response.json({ registered: true, creatorAddress: wallet, createdCode: "EXAMPLE" });
    assert.equal(await checkAffiliateAvailability(42161, wallet, "example"), true);
  } finally { globalThis.fetch = originalFetch; await vite.close(); }
});
