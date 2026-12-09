import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { NextApiRequest, NextApiResponse } from "next";
import { newDb } from "pg-mem";
import type { Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createLoginMessage } from "../src/features/login/login-message";
import { spotFeeRecoveryMessage } from "../src/features/onboarding/spot/spot-fee-recovery-message";
import { spotPaymentHandler } from "../server/spot-payment";
import type { verifyFee } from "../server/spot-fee-chain";

const db = newDb();
db.public.none(`CREATE TABLE workspaces (product text, partner_id text);
  CREATE TABLE spot_deposits (id uuid PRIMARY KEY, owner_wallet text, recipient text, chain_id int,
    token_address text, amount_raw bigint, first_block bigint, partner_id text UNIQUE, attempt_tag text,
    tx_hash text, verified_at timestamptz, log_index int, transaction_details jsonb, request_id uuid);`);
db.public.none(await readFile("migrations/032_spot_wallet_prompt.sql", "utf8"));
db.public.none((await readFile("migrations/036_spot_deposit_drafts.sql", "utf8")).replace("SET LOCAL lock_timeout = '5s';", ""));
const { Pool } = db.adapters.createPg();
const database = new Pool();
const wallet = privateKeyToAccount(generatePrivateKey());
const address = wallet.address.toLowerCase();
const login = { version: 1, address: wallet.address, origin: "http://localhost:3000", signedAt: new Date().toISOString(), nonce: randomUUID() };
const proof = { ...login, signature: await wallet.signMessage({ message: createLoginMessage(login) }) };
const paymentId = randomUUID();
const original = `0x${"a".repeat(64)}` as Hex;
const replacement = `0x${"b".repeat(64)}` as Hex;
let outcome: "pending" | "invalid" | "confirmed" | "reverted" = "pending";
let remoteAddress = "127.0.0.2";
const verify: typeof verifyFee = async (hash, attempt) => {
  assert.equal(attempt.owner_wallet, address);
  if (outcome === "reverted") return { state: "reverted" };
  assert.equal(attempt.attempt_tag, expectedTag);
  if (outcome !== "confirmed" || hash !== replacement) return { state: outcome === "invalid" ? "invalid" : "pending" };
  return { state: "confirmed", index: 0, details: {
    transactionHash: hash, from: address, to: attempt.recipient, token: "USDC", amountRaw: String(attempt.amount_raw),
    decimals: 6, blockNumber: "101", blockHash: replacement, gasUsed: "10", status: "success" } };
};
async function post(action: string, values: Record<string, unknown> = {}) {
  const req = { method: "POST", headers: { host: "localhost:3000", origin: "http://localhost:3000", "content-type": "application/json" },
    socket: { remoteAddress }, body: { partnerId: "recovery", address, paymentId, tagged: true, action, ...values } } as NextApiRequest;
  let status = 200;
  let body = {} as { state: string; id: string; hash?: Hex; tag: Hex; started: boolean; promptAvailable: boolean; token?: string; code?: string; assignedPartnerId?: string };
  const res = { setHeader() {}, status(value: number) { status = value; return this; }, json(value: typeof body) { body = value; } } as unknown as NextApiResponse;
  await spotPaymentHandler(req, res, { database, registryKeys: async () => [], nextBlock: async () => 100n, verify,
    availableId: async (_db, requested) => requested + "1" });
  return { status, ...body };
}

const first = await post("reserve");
assert.equal(first.status, 200);
const { id } = first;
const expectedTag = first.tag;
assert.equal(db.public.one("SELECT partner_id FROM spot_deposits").partner_id, null);
// A lost reservation response or a reload must not strand an unprompted payment.
assert.equal((await post("status")).promptAvailable, true);
assert.equal((await post("reserve")).id, id);
const promptId = randomUUID();
const competitor = randomUUID();
const claims = await Promise.all([post("prompt", { id, promptId }), post("prompt", { id, promptId: competitor })]);
assert.equal(claims.filter(value => value.started).length, 1);
const winner = claims[0].started ? promptId : competitor;
const loser = claims[0].started ? competitor : promptId;
assert.equal((await post("prompt", { id, promptId: winner })).started, true);
assert.equal((await post("release", { id, promptId: loser })).status, 409);
assert.equal((await post("status")).promptAvailable, false);
assert.equal((await post("prompt", { id, promptId: loser })).started, false);

// Keep polling the original when the replacement is missing, unrelated or unverified.
assert.equal((await post("check", { id, hash: original })).state, "pending");
assert.equal((await post("recover", { id, hash: replacement })).code, "candidate_pending");
assert.equal((await post("status")).hash, original);
outcome = "invalid";
assert.equal((await post("recover", { id, hash: replacement })).code, "invalid_candidate");
assert.equal((await post("status")).hash, original);
assert.equal((await post("recover", { id, hash: replacement, paymentId: randomUUID() })).state, "unpaid");
assert.equal((await post("status")).hash, original);
outcome = "confirmed";
const recovered = await post("recover", { id, hash: replacement });
assert.equal(recovered.state, "paid");
assert.equal(recovered.hash, replacement);
assert.equal(recovered.assignedPartnerId, "recovery1");
assert.equal((await post("status", { partnerId: "recovery1" })).token, recovered.token);
assert.ok(recovered.token);
assert.equal((await post("check", { id, hash: original })).hash, replacement);
assert.equal((await post("reserve")).state, "paid");

const otherAttempt = { partnerId: "cancelled", paymentId: randomUUID() };
const reserved = await post("reserve", otherAttempt);
const claim = { ...otherAttempt, id: reserved.id, promptId: randomUUID() };
assert.equal((await post("prompt", claim)).started, true);
assert.equal((await post("release", claim)).state, "unpaid");
assert.equal((await post("status", otherAttempt)).state, "unpaid");

const legacy = { partnerId: "legacy", paymentId: randomUUID(), proof };
const oldFlow = await post("start", legacy);
assert.equal(oldFlow.started, true);
assert.equal((await post("status", legacy)).promptAvailable, false);
assert.equal((await post("prompt", { ...legacy, id: oldFlow.id, promptId: randomUUID() })).started, false);
assert.equal((await post("release", { ...legacy, id: oldFlow.id })).state, "unpaid");
// The original authenticated owner can recover the paid attempt from a different browser.
const recoveredByOwner = await post("owner-status", { paymentId: randomUUID(), proof });
assert.equal(recoveredByOwner.state, "paid");
assert.equal(recoveredByOwner.token, recovered.token);
assert.equal((await post("owner-status", { paymentId: randomUUID() })).status, 401);
remoteAddress = "127.0.0.3";
const freshBrowser = { partnerId: "recovery", paymentId: randomUUID() };
assert.equal((await post("owner-lookup", freshBrowser)).status, 401);
const previousPayment = await post("owner-lookup", { ...freshBrowser, proof });
assert.equal(previousPayment.token, recovered.token);
assert.equal(previousPayment.requestedPartnerId, "recovery");
assert.equal(previousPayment.assignedPartnerId, "recovery1");
assert.equal((await post("owner-lookup", { ...freshBrowser, partnerId: "different", proof })).state, "unpaid");
const lookup = await post("lookup-fee", freshBrowser);
assert.deepEqual(lookup, { status: 200, state: "verify", hash: replacement, requestedPartnerId: "recovery", assignedPartnerId: "recovery1" });
assert.equal((await post("lookup-fee", { ...freshBrowser, partnerId: "different" })).state, "unpaid");
assert.equal((await post("lookup-fee")).token, recovered.token);
const issuedAt = new Date().toISOString();
const message = spotFeeRecoveryMessage({ address: wallet.address, origin: login.origin, hash: replacement,
  partnerId: "recovery1", issuedAt, paymentId: freshBrowser.paymentId });
const recovery = { hash: replacement, issuedAt, signature: await wallet.signMessage({ message }) };
assert.equal((await post("lookup-fee", { ...freshBrowser, recovery })).token, recovered.token);
assert.equal((await post("lookup-fee", { ...freshBrowser, paymentId: randomUUID(), recovery })).status, 403);
assert.equal((await post("lookup-fee", { ...freshBrowser, recovery: { ...recovery, issuedAt: "2000-01-01T00:00:00.000Z" } })).status, 403);
const restored = { ...freshBrowser, partnerId: "recovery1", receiptToken: recovered.token };
assert.equal((await post("status", restored)).token, recovered.token);
assert.equal((await post("status", { ...restored, receiptToken: "0".repeat(64) })).status, 403);
assert.equal((await post("lookup-fee", { ...freshBrowser, address: privateKeyToAccount(generatePrivateKey()).address })).state, "unpaid");
remoteAddress = "127.0.0.4";
const retry = { partnerId: "retry", paymentId: randomUUID() };
const failed = await post("reserve", retry);
assert.equal((await post("prompt", { ...retry, id: failed.id, promptId: randomUUID() })).started, true);
outcome = "reverted";
assert.equal((await post("check", { ...retry, id: failed.id, hash: original })).code, "reverted");
assert.equal((await post("check", { ...retry, id: failed.id, hash: original })).state, "unpaid");
const fresh = await post("reserve", retry);
assert.notEqual(fresh.id, failed.id);
assert.equal((await post("check", { ...retry, id: failed.id, hash: original })).id, fresh.id);
assert.equal((await post("prompt", { ...retry, id: fresh.id, promptId: randomUUID() })).started, true);
await database.end();
console.log("Lost reservations, concurrent wallet prompts and verified replacement hashes recover on the original Spot payment.");
