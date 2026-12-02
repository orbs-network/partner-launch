import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

test("Perps balance is checked for the exact wallet and selected global lane", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  try {
    const { hasPerpsTradingBalance, perpsAccountBalanceHandler } = await vite.ssrLoadModule("/server/perps-account-balance.ts");
    const wallet = "0x1111111111111111111111111111111111111111";
    const reply = balance => async (url, options) => {
      assert.equal(url, `https://perps-api.orbs.network/api/v1/user/${wallet}`);
      assert.equal(options.headers["X-Partner-Chain-Key"], "global:8453");
      assert.equal(options.headers["X-Chain-ID"], "8453");
      return Response.json({ user: { address: wallet, balance } });
    };
    assert.equal(await hasPerpsTradingBalance(8453, wallet, reply("99999")), false);
    assert.equal(await hasPerpsTradingBalance(8453, wallet, reply("100000")), true);
    assert.equal(await hasPerpsTradingBalance(8453, wallet, reply("100001")), true);
    assert.equal(await hasPerpsTradingBalance(8453, wallet, reply("0")), false);
    assert.equal(await hasPerpsTradingBalance(8453, wallet, reply("-1")), false);
    await assert.rejects(hasPerpsTradingBalance(8453, wallet, reply("0.1")));
    await assert.rejects(hasPerpsTradingBalance(8453, wallet, async () => Response.json({ user: { address: "0x2222222222222222222222222222222222222222", balance: "1" } })));
    await assert.rejects(hasPerpsTradingBalance(8453, wallet, async () => new Response("unavailable", { status: 503 })));
    let status;
    const res = { setHeader() {}, writeHead(value) { status = value; return this; }, end() {} };
    await perpsAccountBalanceHandler({ method: "GET", url: `/api/perps-account-balance?chainId=8453&chainId=1&address=${wallet}`, headers: {}, socket: {} }, res);
    assert.equal(status, 400);
  } finally { await vite.close(); }
});

test("prefetched balance is reused for the same wallet and network", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  const originalFetch = globalThis.fetch;
  try {
    const { QueryClient } = await import("@tanstack/react-query");
    const { perpsAccountBalanceOptions } = await vite.ssrLoadModule("/src/features/onboarding/hooks/usePerpsAccountBalance.ts");
    const client = new QueryClient();
    const wallet = "0x1111111111111111111111111111111111111111";
    let requests = 0;
    globalThis.fetch = async () => { requests++; return Response.json({ hasBalance: true }); };
    assert.equal(await client.fetchQuery(perpsAccountBalanceOptions(42161, wallet)), true);
    assert.equal(await client.fetchQuery(perpsAccountBalanceOptions(42161, wallet)), true);
    assert.equal(requests, 1);
    assert.equal(await client.fetchQuery(perpsAccountBalanceOptions(8453, wallet)), true);
    assert.equal(requests, 2);
    client.clear();
  } finally { globalThis.fetch = originalFetch; await vite.close(); }
});
