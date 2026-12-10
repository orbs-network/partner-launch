import assert from "node:assert/strict";
import type { IncomingMessage, ServerResponse } from "node:http";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { signSubpartnerRegistration } from "../src/features/onboarding/subpartner-registration";
import type { Pool } from "pg";
import perpsSubmitHandler from "../src/pages/api/perps-submit";
import { TERMS_VERSION } from "../src/features/onboarding/terms-policy";
import { walletRequestSummary } from "../server/request-repository";
import { verifiedPerpsFunding } from "../server/perps-verified-funding";

const id = crypto.randomUUID(), token = "a".repeat(64);
const signer = privateKeyToAccount(generatePrivateKey());
const wallet = signer.address;
const contractAddress = "0x5FbDB2315678afecb367f032d93F642f64180aa3";
const lane = { chainId: 42161, contractAddress } as const;
const registration = await signSubpartnerRegistration(lane, wallet, 25, data => signer.signTypedData(data));
const body = { affiliateId: registration.code, registration: registration.body, requestId: id, accessToken: token, appName: "Sample DEX", ownerWallet: wallet, revenueWallet: wallet,
  chainIds: [42161], builderFeeTenthsBps: 25, launchPath: "creator", contact: "sample_team",
  policyVersion: TERMS_VERSION, policyAccepted: true };
const deliveredAt = new Date("2026-12-01T00:00:00Z");
let delivered = false, acceptNotification = false, failDeliveryWrite = false, notifications = 0;
let savedDetails: Record<string, unknown> | undefined;
const commands: string[] = [];
let durableJob = false, job = false, skipped = false;

const transaction = {
  query: async (sql: string, args: unknown[] = []) => {
    commands.push(sql);
    if (sql === "BEGIN") job = durableJob;
    if (sql.startsWith("UPDATE workspaces SET notification_state = 'sending'")) {
      if (job) return { rowCount: 0, rows: [] };
      job = true; return { rowCount: 1, rows: [{ notification_attempts: 1 }] };
    }
    if (sql.startsWith("SELECT pg_advisory") || sql.startsWith("SELECT 1 FROM workspaces")) return { rowCount: 0, rows: [] };
    if (sql.startsWith("UPDATE workspaces SET details = details ||")) {
      assert.match(sql, /"notificationSkipped":true/);
      skipped = true;
      return { rowCount: 1, rows: [] };
    }
    if (sql.startsWith("UPDATE workspaces SET verified_funding")) {
      assert.equal(JSON.parse(String(args[1])).message.code, body.affiliateId);
      assert.equal(args[2], null);
      return { rowCount: 1, rows: [] };
    }
    if (sql.startsWith("INSERT INTO workspaces")) {
      assert.equal(args[4], wallet.toLowerCase());
      assert.equal(args[5], null);
      assert.equal(args[7], body.affiliateId);
      const details = JSON.parse(String(args[3]));
      if (delivered && JSON.stringify(details) !== JSON.stringify(savedDetails)) return { rowCount: 0, rows: [] };
      savedDetails = details;
      return { rowCount: 1, rows: [{ created_at: deliveredAt, delivered_at: delivered ? deliveredAt : null, notification_skipped: skipped, notification_state: durableJob ? "sending" : null }] };
    }
    if (sql.startsWith("UPDATE workspaces SET delivered_at")) {
      assert.equal(args[2], 1);
      if (failDeliveryWrite) throw new Error("Temporary database error");
      delivered = true;
      return { rowCount: 1, rows: [{ delivered_at: deliveredAt }] };
    }
    if (sql === "COMMIT") durableJob = job;
    assert.ok(["BEGIN", "COMMIT", "ROLLBACK"].includes(sql), "Unexpected database operation");
    return { rowCount: 0, rows: [] };
  }, release() {},
};
const database = { connect: async () => transaction, query: transaction.query } as unknown as Pool;

let nextIP = 0;
async function submit(override = {}, url = "/api/perps-submit") {
  const request = { method: "POST", url, socket: { remoteAddress: `127.0.0.${++nextIP}` },
    headers: { host: "localhost", origin: "http://localhost", "content-type": "application/json" },
    body: { ...body, ...override } } as unknown as IncomingMessage;
  let status = 0, payload = "";
  const response = { setHeader(header: string) { assert.notEqual(header.toLowerCase(), "set-cookie"); },
    writeHead(code: number) { status = code; return response; }, end(value: string) { payload = value; } } as unknown as ServerResponse;
  await perpsSubmitHandler(request, response, { database });
  return { status, payload: JSON.parse(payload) };
}

process.env.SPOT_TELEGRAM_BOT_TOKEN = "123:test";
process.env.SPOT_TELEGRAM_CHAT_ID = "123";
const previous = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  if (String(input) === "https://perps-api.orbs.network/api/v1/partner-registry?partner=global&chainId=42161")
    return Response.json({ schemaVersion: 1, lanes: [{ ...lane, partnerId: "global", status: "enabled", collateralAddress: wallet, collateralDecimals: 6 }] });
  assert.equal(String(input), "https://api.telegram.org/bot123:test/sendMessage");
  assert.equal(durableJob, true);
  notifications++;
  const payload = JSON.parse(String(init?.body));
  assert.deepEqual(payload.reply_markup.inline_keyboard, [[{ text: "Open workspace", url: `https://launch.orbs.network/admin/workspaces/${id}` }]]);
  const sent = payload.text;
  assert.doesNotMatch(sent, /deposit verified|verified deposit/i);
  assert.match(sent, /<b>Sample DEX · Perps workspace request<\/b>/);
  assert.match(sent, /language-json/);
  assert.match(sent, /Contact: @sample_team/);
  return acceptNotification ? Response.json({ ok: true, result: { message_id: 1 } }) : new Response(null, { status: 503 });
};
const hash = `0x${"1".repeat(64)}` as const;
try {
  const otherSigner = privateKeyToAccount(generatePrivateKey());
  const wrong = await signSubpartnerRegistration(lane, wallet, 25, data => otherSigner.signTypedData(data), registration.code);
  assert.equal((await submit({ registration: wrong.body })).status, 403);
  for (const invalid of [{ registration: undefined }, { registration: "legacy payload" }, { policyAccepted: false }, { chainIds: [56, 42161] }, { chainIds: [8453] }, { chainIds: [9745] },
    { policyVersion: "expired" }, { appName: "!!" }, { ownerWallet: "invalid" }, { affiliateId: "***" }]) {
    assert.equal((await submit(invalid)).status, 400);
  }
  assert.equal(notifications, 0);
  assert.deepEqual((await submit()).payload, { created: true, delivered: false, submittedAt: deliveredAt.toISOString() });
  assert.ok(commands.includes("ROLLBACK"));
  assert.equal(delivered, false);
  assert.deepEqual((await submit()).payload, { created: true, delivered: false, submittedAt: deliveredAt.toISOString() });
  durableJob = false; // Operator checked the chat and released the retry.
  acceptNotification = true;
  failDeliveryWrite = true;
  assert.deepEqual((await submit()).payload, { created: true, delivered: false, submittedAt: deliveredAt.toISOString() });
  assert.ok(commands.at(-1)?.startsWith("UPDATE workspaces SET delivered_at"));
  assert.equal(delivered, false);
  failDeliveryWrite = false;
  assert.deepEqual((await submit()).payload, { created: true, delivered: false, submittedAt: deliveredAt.toISOString() });
  delivered = true; // Operator confirms the already received message.
  const ack = { created: true, delivered: true, submittedAt: deliveredAt.toISOString() };
  assert.deepEqual((await submit()).payload, ack);
  assert.deepEqual((await submit()).payload, ack);
  assert.equal(notifications, 2);
  assert.equal((await submit({ contact: "changed_team" })).status, 409);
  assert.equal(notifications, 2);
  assert.ok(savedDetails);
  assert.equal(savedDetails.reviewOnly, undefined);
  assert.equal(savedDetails.ownerWallet, wallet);
  delivered = false;
  durableJob = false;
  const existing = await signSubpartnerRegistration(lane, wallet, 25, data => signer.signTypedData(data), "MYDEX");
  body.affiliateId = existing.code;
  body.registration = existing.body;
  assert.equal((await submit({ depositTxHash: hash })).status, 200);
  assert.equal(notifications, 3);
  delivered = false;
  durableJob = false;
  const subpartner = await signSubpartnerRegistration(lane, wallet, 25, data => signer.signTypedData(data), "SP-EXISTING");
  body.affiliateId = subpartner.code;
  body.registration = subpartner.body;
  assert.equal((await submit()).status, 200);
  assert.equal(notifications, 4);
  assert.ok(!JSON.stringify(savedDetails).includes("sample_team"));
  delivered = false;
  durableJob = false;
  const silent = "/api/perps-submit?skip-tg=true";
  assert.equal((await submit({ registration: wrong.body }, silent)).status, 400);
  assert.equal(skipped, false);
  const saved = { created: true, delivered: false, notificationSkipped: true, submittedAt: deliveredAt.toISOString() };
  assert.deepEqual((await submit({}, silent)).payload, saved);
  assert.equal(skipped, true);
  assert.equal(durableJob, false);
  assert.deepEqual((await submit()).payload, saved);
  assert.equal(notifications, 4);
  const summary = walletRequestSummary({ id, product: "perps", owner_wallet: null, affiliate_id: null, partner_id: null,
    status: "pending", created_at: deliveredAt, details: { appName: "Sample DEX", reviewOnly: true, requestedPartnerId: "SAMPLEDEX" } });
  assert.equal(summary.status, "pending");
  assert.equal(summary.reviewOnly, true);
  assert.deepEqual(summary.ownerWallets, []);
  assert.equal(summary.partnerId, "SAMPLEDEX");
  assert.ok(!("affiliateId" in summary) && !("attemptFingerprint" in summary));
} finally { globalThis.fetch = previous; }
console.log("Perps submission without funding or referral checks, DEX ID signatures, delivery retries and historical review records passed.");

// A historical balance row has no transaction hash and must not be reported as a paid deposit.
for (const [row, result] of [
  [{ transaction_hash: null }, { hasDeposited: false, hasBalance: true }],
  [{ transaction_hash: hash }, { hasDeposited: true, hasBalance: false, verifiedHash: hash }],
  [undefined, { hasDeposited: false, hasBalance: false }],
] as const) {
  const existing = { query: async () => ({ rows: row ? [row] : [] }) } as unknown as Pool;
  assert.deepEqual(await verifiedPerpsFunding(existing, 42161, wallet), result);
}

// A fresh browser recognizes an existing deposit from the wallet/network lookup alone.
const { readDepositStatus } = await import("../src/features/onboarding/perps-deposit-status");
let depositReads = 0;
globalThis.fetch = async (url, init) => {
  assert.equal(init?.method ?? "GET", "GET");
  const lookup = new URL(String(url), "http://localhost");
  assert.equal(lookup.pathname, "/api/perps-deposits");
  assert.equal(lookup.searchParams.get("chainId"), "42161");
  assert.equal(lookup.searchParams.get("address"), wallet);
  assert.equal(lookup.searchParams.has("hash"), false);
  depositReads++;
  return Response.json({ hasDeposited: true, verifiedHash: hash });
};
try {
  assert.deepEqual(await readDepositStatus(42161, wallet), { hasDeposited: true, verifiedHash: hash });
  assert.equal(depositReads, 1);
} finally { globalThis.fetch = previous; }
