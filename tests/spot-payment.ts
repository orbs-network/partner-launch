import assert from "node:assert/strict";
import { encodeAbiParameters, encodeEventTopics, erc20Abi, parseUnits, type Address, type TransactionReceipt } from "viem";
import type { PoolClient } from "pg";
import { matchingFeeLog } from "../server/spot-fee-chain";
import { claimSpotFee, PaymentRequired, submissionToken } from "../server/spot-fee-claim";
import { FUNDING_TOKEN_ADDRESS } from "../src/config/funding";

const owner = "0x1234567890123456789012345678901234567890" as Address;
const recipient = "0xa256c6eDdE61e66A113334315caC9C2C8a5ac668" as Address;
const other = "0x1111111111111111111111111111111111111111" as Address;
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
const client = { query: async (_query: string, parameters: unknown[]) => { calls++; assert.deepEqual(parameters, [id, owner.toLowerCase(), "example"]); return { rowCount: 1 }; } } as unknown as PoolClient;
await claimSpotFee(client, record);
assert.equal(calls, 1);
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
  if (sql.startsWith("INSERT INTO portal_setup_requests")) return { rowCount: 1, rows: [{ delivered_at: null }] };
  if (sql.startsWith("UPDATE portal_partner_payments")) return { rowCount: 0, rows: [] };
  return { rowCount: 0, rows: [] };
}, release: () => {} };
const database = { connect: async () => transaction } as unknown as import("pg").Pool;
const request = { method: "POST", url: "/api/spot-submit", headers: { host: "localhost:3000", origin: "http://localhost:3000", "content-type": "application/json" },
  socket: { remoteAddress: "127.0.0.1" }, body: { appName: "Sample Dex", feesWallet: owner, ownerWallet: owner, integrationMode: "existing",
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
  if (sql.startsWith("INSERT INTO portal_setup_requests")) return { rowCount: 1, rows: [{ delivered_at: null }] };
  if (sql.startsWith("UPDATE portal_partner_payments")) return { rowCount: 1, rows: [{ id }] };
  if (sql.startsWith("UPDATE portal_setup_requests SET delivered_at")) return { rowCount: 1, rows: [{ delivered_at: new Date("2026-12-03T00:00:00Z") }] };
  return { rowCount: 0, rows: [] };
}, release: () => {} };
const confirmedDatabase = { connect: async () => confirmedTransaction } as unknown as import("pg").Pool;
status = 0; responseBody = ""; deliveries = 0;
globalThis.fetch = async () => { deliveries++; return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 }); };
try { await spotSubmitHandler(request, response, confirmedDatabase); } finally { globalThis.fetch = oldFetch; }
assert.equal(status, 200);
assert.equal(deliveries, 1);
assert.ok(confirmedCommands.includes("COMMIT"));
assert.ok(confirmedCommands.findIndex(sql => sql.startsWith("UPDATE portal_partner_payments")) < confirmedCommands.findIndex(sql => sql.startsWith("UPDATE portal_setup_requests SET delivered_at")));
console.log("Verified Spot payments are claimed before acknowledged delivery.");

confirmedCommands.length = 0; status = 0; deliveries = 0;
globalThis.fetch = async () => { deliveries++; return new Response(JSON.stringify({ ok: false }), { status: 500 }); };
try { await spotSubmitHandler(request, response, confirmedDatabase); } finally { globalThis.fetch = oldFetch; }
assert.equal(status, 502);
assert.equal(deliveries, 1);
assert.ok(confirmedCommands.includes("ROLLBACK"));
assert.ok(!confirmedCommands.includes("COMMIT"));
console.log("A failed notification rolls back the payment claim for retry.");
