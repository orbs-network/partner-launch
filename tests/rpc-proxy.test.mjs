import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

test("RPC proxy keeps credentials on the server and limits requests to supported reads", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  const originalFetch = globalThis.fetch, originalUrl = process.env.RPC_URL;
  try {
    process.env.RPC_URL = "https://rpc.example/rpc?key=private-test-key";
    const { rpcProxyHandler } = await vite.ssrLoadModule("/server/rpc-proxy.ts");
    const calls = [];
    globalThis.fetch = async (url, options) => {
      calls.push({ url: String(url), body: JSON.parse(options.body) });
      if (calls.length === 1) return Response.json({ jsonrpc: "2.0", id: 1, result: "0xa4b1" });
      return Response.json({ jsonrpc: "2.0", id: 7, error: { code: -32000, message: String(url) } });
    };
    async function invoke(body, url = "/api/rpc?chainId=42161", origin = "http://localhost:5173") {
      let status, payload;
      const response = { setHeader() {}, writeHead(value) { status = value; return this; }, end(value) { payload = JSON.parse(value); } };
      await rpcProxyHandler({ method: "POST", url, body, headers: { host: "localhost:5173", origin, "content-type": "application/json" }, socket: {} }, response);
      return { status, payload };
    }
    const request = { jsonrpc: "2.0", id: 7, method: "eth_call", params: [] };
    const result = await invoke(request);
    assert.equal(result.status, 200);
    assert.equal(JSON.stringify(result).includes("private-test-key"), false);
    assert.equal(new URL(calls[0].url).searchParams.get("chainId"), "42161");
    assert.equal(new URL(calls[0].url).searchParams.get("appId"), "partner-portal");
    assert.equal((await invoke({ ...request, method: "eth_sendRawTransaction" })).status, 400);
    assert.equal((await invoke({ ...request, method: "eth_getProof" })).status, 400);
    assert.equal((await invoke({ ...request, method: "eth_getStorageAt" })).status, 400);
    assert.equal((await invoke({ ...request, method: "eth_getLogs", params: [{ fromBlock: "earliest", toBlock: "latest" }] })).status, 400);
    assert.equal((await invoke({ ...request, method: "eth_getLogs", params: [{ fromBlock: "0x1", toBlock: "0x138b" }] })).status, 400);
    assert.equal((await invoke(request, "/api/rpc?chainId=123456")).status, 400);
    assert.equal((await invoke(request, undefined, "https://untrusted.example")).status, 403);
    assert.equal(calls.length, 2);
  } finally { globalThis.fetch = originalFetch; if (originalUrl === undefined) delete process.env.RPC_URL; else process.env.RPC_URL = originalUrl; await vite.close(); }
});

test("portal transport batches independent RPC reads", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  const originalFetch = globalThis.fetch;
  try {
    const { getTransport } = await vite.ssrLoadModule("/src/config/chains.ts");
    const { createPublicClient } = await import("viem");
    const { arbitrum } = await import("viem/chains");
    const requests = [];
    globalThis.fetch = async (url, options) => {
      const body = JSON.parse(options.body);
      requests.push({ url, body });
      return Response.json(body.map(call => ({ jsonrpc: "2.0", id: call.id, result: call.method === "eth_chainId" ? "0xa4b1" : "0x10" })));
    };
    const client = createPublicClient({ chain: arbitrum, transport: getTransport(arbitrum) });
    const [chain, block] = await Promise.all([client.getChainId(), client.getBlockNumber()]);
    assert.equal(chain, arbitrum.id);
    assert.equal(block, 16n);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, "/api/rpc?chainId=42161");
    assert.deepEqual(requests[0].body.map(call => call.method).sort(), ["eth_blockNumber", "eth_chainId"]);
  } finally { globalThis.fetch = originalFetch; await vite.close(); }
});
