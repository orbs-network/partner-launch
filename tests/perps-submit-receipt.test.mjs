import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "vite";
import { newDb, DataType } from "pg-mem";
import { encodeFunctionData, padHex, parseUnits } from "viem";

test("server rejects failed or unrelated deposit receipts", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  try {
    const { assertPerpsDepositMatches } = await vite.ssrLoadModule("/server/perps-deposit-receipt.ts");
    const { depositAbi } = await vite.ssrLoadModule("/src/features/onboarding/funding.ts");
    const payer = "0x1111111111111111111111111111111111111111", rollup = "0x2222222222222222222222222222222222222222", other = "0x3333333333333333333333333333333333333333", hash = `0x${"a".repeat(64)}`;
    const receipt = { status: "success", transactionHash: hash };
    const target = { rollup, decimals: 6 };
    const tx = { from: payer, to: rollup, input: encodeFunctionData({ abi: depositAbi, functionName: "depositForAccount", args: [padHex(payer, { size: 32 }), parseUnits("0.1", 6)] }) };
    assert.doesNotThrow(() => assertPerpsDepositMatches(receipt, tx, target, payer, hash));
    assert.throws(() => assertPerpsDepositMatches({ ...receipt, status: "reverted" }, tx, target, payer, hash));
    assert.throws(() => assertPerpsDepositMatches(receipt, { ...tx, from: other }, target, payer, hash));
    assert.throws(() => assertPerpsDepositMatches(receipt, { ...tx, to: other }, target, payer, hash));
    assert.throws(() => assertPerpsDepositMatches(receipt, { ...tx, input: "0x" }, target, payer, hash));
    assert.throws(() => assertPerpsDepositMatches(receipt, { ...tx, input: encodeFunctionData({ abi: depositAbi, functionName: "depositForAccount", args: [padHex(payer, { size: 32 }), 1n] }) }, target, payer, hash));
  } finally { await vite.close(); }
});

test("Perps submission requires a receipt, sends it only to Telegram, and stores the hash", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  const memory = newDb();
  memory.public.registerFunction({ name: "length", args: [DataType.text], returns: DataType.integer, implementation: value => value.length });
  memory.public.registerFunction({ name: "jsonb_typeof", args: [DataType.jsonb], returns: DataType.text, implementation: value => Array.isArray(value) ? "array" : typeof value });
  memory.public.registerFunction({ name: "hashtextextended", args: [DataType.text, DataType.integer], returns: DataType.integer, implementation: () => 1 });
  memory.public.registerFunction({ name: "pg_advisory_xact_lock", args: [DataType.integer], returns: DataType.integer, implementation: () => 1 });
  const { Pool } = memory.adapters.createPg();
  const database = new Pool();
  const originalFetch = globalThis.fetch;
  const originalToken = process.env.SPOT_TELEGRAM_BOT_TOKEN, originalChat = process.env.SPOT_TELEGRAM_CHAT_ID;
  try {
    memory.public.none(await readFile("migrations/001_setup_requests.sql", "utf8"));
    memory.public.none(await readFile("migrations/002_request_wallet.sql", "utf8"));
    memory.public.none("ALTER TABLE portal_setup_requests ADD COLUMN partner_id text");
    memory.public.none("ALTER TABLE portal_setup_requests ADD COLUMN affiliate_id text");
    const { perpsSubmitHandler } = await vite.ssrLoadModule("/server/perps-submit.ts");
    const { TERMS_VERSION } = await vite.ssrLoadModule("/src/features/onboarding/terms-policy.ts");
    const { listWalletRequests } = await vite.ssrLoadModule("/server/request-repository.ts");
    const { readRequest } = await vite.ssrLoadModule("/src/features/pending-requests/request-record.ts");
    process.env.SPOT_TELEGRAM_BOT_TOKEN = "123:abc";
    process.env.SPOT_TELEGRAM_CHAT_ID = "123";
    const wallet = "0x0000000000000000000000000000000000000001", hash = `0x${"a".repeat(64)}`;
    const body = { requestId: crypto.randomUUID(), accessToken: "a".repeat(64), appName: "Example", affiliateId: "example", ownerWallet: wallet, revenueWallet: wallet, chainIds: [42161], builderFeeTenthsBps: 0, launchPath: "creator", policyAccepted: true, policyVersion: TERMS_VERSION };
    let calls = 0, form;
    globalThis.fetch = async (url, options) => { calls++; assert.match(String(url), /sendDocument$/); form = options.body; return Response.json({ ok: true, result: { message_id: 123 } }); };
    async function submit(payload, verifyReceipt, overrides = {}) {
      let status, result;
      const response = { setHeader() {}, getHeader() {}, writeHead(value) { status = value; return this; }, end(value) { result = JSON.parse(value); } };
      await perpsSubmitHandler({ method: "POST", body: payload, headers: { host: "localhost:5173", origin: "http://localhost:5173", "content-type": "application/json" }, socket: { remoteAddress: `receipt-${crypto.randomUUID()}` } }, response, { database, verifyReceipt, ...overrides });
      return { status, result };
    }
    assert.equal((await submit(body, async () => { throw new Error("should not fetch"); })).status, 400);
    assert.equal((await submit({ ...body, depositTxHash: hash }, async () => { throw new Error("missing"); })).status, 503);
    assert.equal(calls, 0);
    assert.equal((await database.query("SELECT count(*)::int AS count FROM portal_setup_requests")).rows[0].count, 0);
    const verified = { status: "success", transactionHash: hash, blockNumber: "12345", gasUsed: "50000", logs: [{ logIndex: 1 }] };
    const result = await submit({ ...body, depositTxHash: hash }, async (chain, owner, received) => { assert.equal(chain, 42161); assert.equal(owner, wallet); assert.equal(received, hash); return JSON.stringify(verified); });
    assert.equal(result.status, 200);
    assert.equal(calls, 1);
    assert.equal((await submit({ ...body, depositTxHash: hash }, async () => JSON.stringify(verified))).status, 200);
    assert.equal(calls, 1, "Retrying the same setup must not send another notification");
    assert.match(form.get("caption"), /Deposit status: success/);
    assert.match(form.get("caption"), /Deposit block: 12345/);
    assert.match(form.get("caption"), /Deposit gas used: 50000/);
    assert.match(form.get("caption"), new RegExp(`Deposit explorer: https://arbiscan.io/tx/${hash}`));
    assert.deepEqual(JSON.parse(await form.get("document").text()).receipt, verified);
    const saved = (await database.query("SELECT details FROM portal_setup_requests WHERE id = $1", [body.requestId])).rows[0].details;
    assert.equal(saved.depositTxHash, hash);
    assert.equal(saved.depositChainId, 42161);
    assert.equal("receipt" in saved, false);
    const display = readRequest((await listWalletRequests(database, wallet))[0]);
    assert.equal(display.depositTxHash, hash);
    assert.equal(display.depositChainId, 42161);
    const existing = { ...body, requestId: crypto.randomUUID(), affiliateId: "existing", reuseAffiliate: true };
    assert.equal((await submit(existing)).status, 400, "Existing balance cannot bypass the deposit receipt");
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalToken === undefined) delete process.env.SPOT_TELEGRAM_BOT_TOKEN; else process.env.SPOT_TELEGRAM_BOT_TOKEN = originalToken;
    if (originalChat === undefined) delete process.env.SPOT_TELEGRAM_CHAT_ID; else process.env.SPOT_TELEGRAM_CHAT_ID = originalChat;
    await database.end(); await vite.close();
  }
});
