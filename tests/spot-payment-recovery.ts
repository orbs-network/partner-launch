import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { NextApiRequest, NextApiResponse } from "next";
import { newDb } from "pg-mem";
import type { Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createLoginMessage } from "../src/features/login/login-message";
import { spotPaymentHandler } from "../server/spot-payment";
import type { verifyFee } from "../server/spot-fee-chain";

const db = newDb();
db.public.none(`CREATE TABLE workspaces (product text, partner_id text);
  CREATE TABLE spot_deposits (id uuid PRIMARY KEY, owner_wallet text, recipient text, chain_id int,
    token_address text, amount_raw bigint, first_block bigint, partner_id text UNIQUE, attempt_tag text,
    tx_hash text, verified_at timestamptz, log_index int, transaction_details jsonb, request_id uuid);`);
db.public.none(await readFile("migrations/032_spot_wallet_prompt.sql", "utf8"));
const { Pool } = db.adapters.createPg();
const database = new Pool();
const wallet = privateKeyToAccount(generatePrivateKey());
const address = wallet.address.toLowerCase();
const login = { version: 1, address: wallet.address, origin: "http://localhost:3000", signedAt: new Date().toISOString(), nonce: randomUUID() };
const proof = { ...login, signature: await wallet.signMessage({ message: createLoginMessage(login) }) };
const paymentId = randomUUID();
const original = `0x${"a".repeat(64)}` as Hex;
const replacement = `0x${"b".repeat(64)}` as Hex;
let outcome: "pending" | "invalid" | "confirmed" = "pending";
const verify: typeof verifyFee = async (hash, attempt) => {
  assert.equal(attempt.owner_wallet, address);
  assert.equal(attempt.attempt_tag, expectedTag);
  if (outcome !== "confirmed" || hash !== replacement) return { state: outcome === "invalid" ? "invalid" : "pending" };
  return { state: "confirmed", index: 0, details: {
    transactionHash: hash, from: address, to: attempt.recipient, token: "USDC", amountRaw: String(attempt.amount_raw),
    decimals: 6, blockNumber: "101", blockHash: replacement, gasUsed: "10", status: "success" } };
};
async function post(action: string, values: Record<string, unknown> = {}) {
  const req = { method: "POST", headers: { host: "localhost:3000", origin: "http://localhost:3000", "content-type": "application/json" },
    socket: { remoteAddress: "127.0.0.2" }, body: { partnerId: "recovery", address, paymentId, tagged: true, action, proof, ...values } } as NextApiRequest;
  let status = 200;
  let body = {} as { state: string; id: string; hash?: Hex; tag: Hex; started: boolean; promptAvailable: boolean; token?: string; code?: string };
  const res = { setHeader() {}, status(value: number) { status = value; return this; }, json(value: typeof body) { body = value; } } as unknown as NextApiResponse;
  await spotPaymentHandler(req, res, { database, nextBlock: async () => 100n, verify });
  return { status, ...body };
}

const first = await post("reserve");
assert.equal(first.status, 200);
const { id } = first;
const expectedTag = first.tag;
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
assert.equal((await post("recover", { id, hash: replacement, paymentId: randomUUID(), proof: undefined })).status, 409);
outcome = "confirmed";
const recovered = await post("recover", { id, hash: replacement });
assert.equal(recovered.state, "paid");
assert.equal(recovered.hash, replacement);
assert.ok(recovered.token);
assert.equal((await post("check", { id, hash: original })).hash, replacement);
assert.equal((await post("reserve")).state, "paid");

const otherAttempt = { partnerId: "cancelled", paymentId: randomUUID() };
const reserved = await post("reserve", otherAttempt);
const claim = { ...otherAttempt, id: reserved.id, promptId: randomUUID() };
assert.equal((await post("prompt", claim)).started, true);
assert.equal((await post("release", claim)).state, "unpaid");
assert.equal((await post("status", otherAttempt)).state, "unpaid");

const legacy = { partnerId: "legacy", paymentId: randomUUID() };
const oldFlow = await post("start", legacy);
assert.equal(oldFlow.started, true);
assert.equal((await post("status", legacy)).promptAvailable, false);
assert.equal((await post("prompt", { ...legacy, id: oldFlow.id, promptId: randomUUID() })).started, false);
assert.equal((await post("release", { ...legacy, id: oldFlow.id })).state, "unpaid");
// The original authenticated owner can recover the paid attempt from a different browser.
const recoveredByOwner = await post("owner-status", { paymentId: randomUUID() });
assert.equal(recoveredByOwner.state, "paid");
assert.equal(recoveredByOwner.token, recovered.token);
assert.equal((await post("reserve", { partnerId: "another", proof: undefined })).status, 401);
await database.end();
console.log("Lost reservations, concurrent wallet prompts and verified replacement hashes recover on the original Spot payment.");
