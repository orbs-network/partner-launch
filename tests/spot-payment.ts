import assert from "node:assert/strict";
import { matchesSpotTransferCall } from "../server/spot-transfer-call";
import { concatHex, encodeFunctionData, encodeAbiParameters, encodeEventTopics, erc20Abi, parseUnits, type Address, type TransactionReceipt } from "viem";
import type { PoolClient } from "pg";
import { feeRecipient, matchingFeeLog } from "../server/spot-fee-chain";
import { claimSpotFee, PaymentRequired, submissionToken } from "../server/spot-fee-claim";
import { FUNDING_TOKEN_ADDRESS } from "../src/config/funding";

const owner = "0x1234567890123456789012345678901234567890" as Address;
const recipient = "0x4E9e2E49ae70B16b6b4EaDc80a25090cE104a1E1" as Address;
const other = "0x1111111111111111111111111111111111111111" as Address;
delete process.env.SPOT_DEPLOYMENT_FEE_RECIPIENT;
assert.equal(feeRecipient(), recipient);
const expected = { owner_wallet: owner.toLowerCase(), recipient: recipient.toLowerCase(), first_block: "100", amount_raw: "100000" };
function receipt(from: Address, to: Address, amount: bigint, token = FUNDING_TOKEN_ADDRESS, block = 101n, status = "success") {
  return { status, blockNumber: block, logs: [{ address: token, topics: encodeEventTopics({ abi: erc20Abi, eventName: "Transfer", args: { from, to } }),
    data: encodeAbiParameters([{ type: "uint256" }], [amount]), logIndex: 2, removed: false }] } as unknown as TransactionReceipt;
}
const amount = parseUnits("0.1", 6);
assert.equal(matchingFeeLog(receipt(owner, recipient, amount), expected), 2);
assert.equal(matchingFeeLog(receipt(owner, recipient, parseUnits("100", 6)), expected), undefined);
assert.equal(matchingFeeLog(receipt(other, recipient, amount), expected), undefined);
assert.equal(matchingFeeLog(receipt(owner, other, amount), expected), undefined);
assert.equal(matchingFeeLog(receipt(owner, recipient, amount, other), expected), undefined);
assert.equal(matchingFeeLog(receipt(owner, recipient, amount, FUNDING_TOKEN_ADDRESS, 99n), expected), undefined);
assert.equal(matchingFeeLog(receipt(owner, recipient, amount, FUNDING_TOKEN_ADDRESS, 101n, "reverted"), expected), undefined);
assert.equal(matchingFeeLog(receipt(owner, recipient, parseUnits("100", 6)), { ...expected, amount_raw: "100000000" }), 2);

process.env.SPOT_PAYMENT_RECEIPT_KEY = "a".repeat(64);
const id = "6cb11ea4-274b-4c49-8e88-33ed2b59dfad";
const record = { id, product: "spot" as const, accessToken: submissionToken(id), ownerWallet: owner, partnerId: "example", details: {} };
let calls = 0;
const client = { query: async (_query: string, parameters: unknown[]) => { calls++; assert.deepEqual(parameters, [id, owner.toLowerCase(), "example"]); return { rowCount: 1, rows: [{ tx_hash: "0x" + "1".repeat(64) }] }; } } as unknown as PoolClient;
const verify = (async () => ({ state: "confirmed" })) as typeof import("../server/spot-fee-chain").verifyFee;
await claimSpotFee(client, record, verify);
await assert.rejects(() => claimSpotFee(client, record, async () => ({ state: "pending" })), PaymentRequired);
assert.equal(calls, 2);
await assert.rejects(() => claimSpotFee(client, { ...record, accessToken: "0".repeat(64) }), PaymentRequired);
const unpaid = { query: async () => ({ rowCount: 0 }) } as unknown as PoolClient;
await assert.rejects(() => claimSpotFee(unpaid, record), PaymentRequired);
console.log("Spot fee transfer matching and payment claim checks passed.");

// An unverified payment must roll the setup back before any Telegram request.
const { spotSubmitHandler } = await import("../server/spot-submit");
process.env.SPOT_TELEGRAM_BOT_TOKEN = "123:test";
process.env.SPOT_TELEGRAM_CHAT_ID = "123";
const commands: string[] = [];
const transaction = { query: async (sql: string) => {
  commands.push(sql);
  if (sql.startsWith("INSERT INTO workspaces")) return { rowCount: 1, rows: [{ delivered_at: null }] };
  if (sql.startsWith("UPDATE spot_deposits")) return { rowCount: 0, rows: [] };
  return { rowCount: 0, rows: [] };
}, release: () => {} };
const database = { connect: async () => transaction } as unknown as import("pg").Pool;
const request = { method: "POST", url: "/api/spot-submit", headers: { host: "localhost:3000", origin: "http://localhost:3000", "content-type": "application/json" },
  socket: { remoteAddress: "127.0.0.1" }, body: { appName: "Sample Dex", feesWallet: owner, ownerWallet: owner, integrationMode: "existing", dexUrl: "https://example.org/dex?a=1&b=2",
    tradingFeePercent: "0", policyAccepted: true, policyVersion: "2026-05-27", requestId: id, accessToken: record.accessToken } } as unknown as import("node:http").IncomingMessage;
let status = 0, responseBody = "", deliveries = 0;
const response = { setHeader: () => {}, writeHead: (value: number) => { status = value; return response; }, end: (body: string) => { responseBody = body; return response; } } as unknown as import("node:http").ServerResponse;
const oldFetch = globalThis.fetch;
globalThis.fetch = async () => { deliveries++; throw new Error("Unexpected Telegram delivery"); };
try { await spotSubmitHandler(request, response, database); } finally { globalThis.fetch = oldFetch; }
assert.equal(status, 409);
assert.match(responseBody, /Verify the Spot deployment fee/);
assert.ok(commands.includes("ROLLBACK"));
assert.equal(deliveries, 0);
console.log("Unverified Spot payments cannot submit or notify the team.");

const confirmedCommands: string[] = [];
const confirmedTransaction = { query: async (sql: string) => {
  confirmedCommands.push(sql);
  if (sql.startsWith("UPDATE workspaces SET notification_state = 'sending'")) return { rowCount: 1, rows: [{ notification_attempts: 1 }] };
  if (sql.startsWith("INSERT INTO workspaces")) return { rowCount: 1, rows: [{ delivered_at: null }] };
  if (sql.startsWith("UPDATE spot_deposits")) return { rowCount: 1, rows: [{ id, tx_hash: "0x" + "1".repeat(64) }] };
  if (sql.startsWith("UPDATE workspaces SET delivered_at")) return { rowCount: 1, rows: [{ delivered_at: new Date("2026-12-03T00:00:00Z") }] };
  return { rowCount: 0, rows: [] };
}, release: () => {} };
const confirmedDatabase = { connect: async () => confirmedTransaction } as unknown as import("pg").Pool;
status = 0; responseBody = ""; deliveries = 0;
globalThis.fetch = async (_url, init) => {
  deliveries++;
  assert.ok(confirmedCommands.includes("COMMIT"), "Workspace must exist before sending its link");
  const payload = JSON.parse(String(init?.body));
  assert.deepEqual(payload.reply_markup.inline_keyboard, [[{ text: "Open workspace", url: `https://launch.orbs.network/admin/workspaces/${id}` }]]);
  assert.equal(payload.parse_mode, "HTML");
  assert.match(payload.text, /<b>Sample Dex · Spot workspace request<\/b>/);
  assert.ok(payload.text.includes('<a href="https://example.org/dex?a=1&amp;b=2">example.org</a>'));
  assert.ok(payload.text.includes(`Fees wallet: <code>${owner}</code>`));
  return Response.json({ ok: true, result: { message_id: 1 } });
};
try { await spotSubmitHandler(request, response, confirmedDatabase, verify); } finally { globalThis.fetch = oldFetch; }
assert.equal(status, 200);
assert.equal(deliveries, 1);
assert.ok(confirmedCommands.includes("COMMIT"));
assert.ok(confirmedCommands.findIndex(sql => sql.startsWith("UPDATE spot_deposits")) < confirmedCommands.findIndex(sql => sql.startsWith("UPDATE workspaces SET delivered_at")));
console.log("Verified Spot payments are claimed before acknowledged delivery.");

confirmedCommands.length = 0; status = 0; deliveries = 0;
globalThis.fetch = async () => { deliveries++; return new Response(JSON.stringify({ ok: false }), { status: 500 }); };
try { await spotSubmitHandler(request, response, confirmedDatabase, verify); } finally { globalThis.fetch = oldFetch; }
assert.equal(status, 502);
assert.equal(deliveries, 1);
assert.ok(!confirmedCommands.some(sql => sql.startsWith("UPDATE workspaces SET delivered_at")));
assert.ok(confirmedCommands.includes("COMMIT"));
console.log("Uncertain delivery preserves the workspace and payment claim for reconciliation.");

await import("./spot-payment-recovery");

await import("./workspace-change");

// A reverted outer batch can prove a failed tagged transfer, even if its inner frame reverted.
const savedRpc = process.env.RPC_URL;
process.env.RPC_URL = "https://rpc.example.test";
const tag = `0x${"ab".repeat(32)}` as const;
const tagged = concatHex([encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [recipient, amount] }), tag]);
const batch = { to: other, hash: tag } as import("viem").Transaction;
globalThis.fetch = async () => Response.json({ result: { type: "CALL", error: "reverted",
  calls: [{ type: "CALL", error: "reverted", from: owner, to: FUNDING_TOKEN_ADDRESS, input: tagged }] } });
try {
  assert.equal(await matchesSpotTransferCall(batch, owner.toLowerCase(), recipient, amount, tag, true), true);
  assert.equal(await matchesSpotTransferCall(batch, owner.toLowerCase(), recipient, amount, tag), false);
  assert.equal(await matchesSpotTransferCall(batch, owner.toLowerCase(), recipient, amount, "0x01", true), false);
} finally {
  globalThis.fetch = oldFetch;
  if (savedRpc === undefined) delete process.env.RPC_URL; else process.env.RPC_URL = savedRpc;
}
