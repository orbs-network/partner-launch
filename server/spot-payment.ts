import { createHash, randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { NextApiRequest, NextApiResponse } from "next";
import { isAddress, zeroAddress, type Hex } from "viem";
import { COLLECT_SPOT_FEE, FUNDING_CHAIN_ID, FUNDING_TOKEN_ADDRESS } from "../src/config/funding.js";
import { requestDatabase } from "./request-database.js";
import { servingOrigin } from "./request-origin.js";
import { partnerIdExists } from "./request-repository.js";
import { allowAttempt } from "./setup-notification.js";
import { authenticateWallet } from "./wallet-session.js";
import { submissionToken } from "./spot-fee-claim.js";
import { feeAmount, feeRecipient, nextFeeBlock, verifyFee } from "./spot-fee-chain.js";

interface FeeRow {
  id: string; wallet_prompt_id: string | null; attempt_tag: Hex | null; request_id: string | null; owner_wallet: string; recipient: string; first_block: string; amount_raw: string; tx_hash: Hex | null; verified_at: Date | null;
}

// NULL marks old single-step payments, whose wallets may already have been prompted.
const reservedPrompt = "00000000-0000-0000-0000-000000000000";
const uuidV4 = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

export async function spotPaymentHandler(req: NextApiRequest, res: NextApiResponse, dependencies?: {
  database: Pool; nextBlock: typeof nextFeeBlock; verify: typeof verifyFee;
}) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).end();
  if (!COLLECT_SPOT_FEE) return res.status(409).json({ error: "Deployment fee collection is paused." });
  const origin = servingOrigin(req);
  if (!origin || req.headers.origin !== origin || (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin")) return res.status(403).end();
  if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json") return res.status(415).end();
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body) || Buffer.byteLength(JSON.stringify(req.body)) > 8192) return res.status(400).json({ error: "Invalid fee request." });
  const { action, address, proof, hash, id, partnerId, paymentId, tagged, promptId } = req.body ?? {};
  if (!["status", "owner-status", "start", "reserve", "prompt", "check", "recover", "release"].includes(action) || typeof address !== "string" || !isAddress(address) || address.toLowerCase() === zeroAddress || typeof partnerId !== "string" || !/^[\p{L}\p{M}\p{N}]{1,80}$/u.test(partnerId))
    return res.status(400).json({ error: "Invalid fee request." });
  if ((tagged === true || paymentId !== undefined) && (typeof paymentId !== "string" || !uuidV4.test(paymentId)))
    return res.status(400).json({ error: "Invalid payment attempt." });
  if ((action === "reserve" || action === "prompt") && tagged !== true)
    return res.status(400).json({ error: "A tagged deposit attempt is required." });
  if ((action === "prompt" || promptId !== undefined) && (typeof promptId !== "string" || !uuidV4.test(promptId)))
    return res.status(400).json({ error: "Invalid wallet prompt." });
  if (!allowAttempt(req, "spot-payment", 30)) return res.status(429).json({ error: "Too many requests. Wait a minute before checking again." });
  try {
    const owner = address.toLowerCase();
    const signedOwner = proof ? (await authenticateWallet(req, proof))?.toLowerCase() === owner : false;
    if ((["start", "reserve", "prompt", "release", "owner-status"].includes(action) || tagged !== true) && !signedOwner) return res.status(401).json({ error: "Verify your wallet to check its payment." });
    // Only the commitment goes on chain. The private draft nonce authorizes recovery.
    const tag: Hex | null = tagged === true
      ? `0x${createHash("sha256").update(JSON.stringify(["spot-fee-v1", owner, partnerId.toLowerCase(), paymentId])).digest("hex")}` : null;
    const db = dependencies?.database ?? requestDatabase();
    const open = () => db.query<FeeRow>("SELECT * FROM spot_deposits WHERE partner_id=$1", [partnerId.toLowerCase()]);
    let row = (await open()).rows[0];
    const idConflict = () => res.status(409).json({ code: "spot_app_id_taken", error: "A new Spot Partner ID is needed." });
    function matchesAttempt(payment: FeeRow) {
      if (payment.owner_wallet !== owner) return false;
      if (action === "owner-status") return signedOwner && !payment.request_id;
      if (payment.attempt_tag) {
        if (payment.attempt_tag === tag) return true;
        // Mutating prompt and release operations still require the matching prompt ID
        // in their conditional updates. Recovery always retains the original on-chain tag.
        if (!signedOwner || payment.request_id) return false;
        return ["status", "check", "recover", "reserve", "prompt"].includes(action) || (action === "release" && promptId !== undefined);
      }
      // An old request ID becomes public after submission. Only an authenticated owner
      // may recover a claimed legacy payment, and only for the original attempt.
      if (payment.id === paymentId) return !payment.request_id || signedOwner;
      return signedOwner && (paymentId === undefined || (tagged === true && !payment.request_id));
    }
    if (row && !matchesAttempt(row)) return idConflict();
    let started = false;
    const starting = action === "start" || action === "reserve";
    if (!row && (action === "status" || starting) && await partnerIdExists(db, partnerId, "spot")) return idConflict();
    if (!row && starting) {
      const recipient = feeRecipient().toLowerCase();
      if (recipient === owner) return res.status(400).json({ error: "Use a wallet other than the deployment fee recipient." });
      const feeId = tag ? randomUUID() : paymentId ?? randomUUID();
      submissionToken(feeId); // Check configuration before prompting for funds.
      const result = await db.query<FeeRow>(
        "INSERT INTO spot_deposits (id,owner_wallet,recipient,chain_id,token_address,amount_raw,first_block,partner_id,attempt_tag,wallet_prompt_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING RETURNING *",
        [feeId,owner,recipient,FUNDING_CHAIN_ID,FUNDING_TOKEN_ADDRESS.toLowerCase(),feeAmount.toString(),(await (dependencies?.nextBlock ?? nextFeeBlock)()).toString(),partnerId.toLowerCase(),tag,action === "reserve" ? reservedPrompt : null]);
      started = action === "start" && !!result.rowCount;
      row = result.rows[0] ?? (await open()).rows[0];
    }
    if (starting && (!row || !matchesAttempt(row))) return idConflict();
    if (!row) return res.json({ state: "unpaid", recipient: feeRecipient() });
    if (row.verified_at) return res.json({ state: "paid", id: row.id, hash: row.tx_hash, token: submissionToken(row.id) });
    if (action === "prompt") {
      if (id !== row.id) return res.status(409).json({ error: "The payment changed. Check its status again." });
      // A lost response can be retried with the same click's private prompt ID.
      const claimed = await db.query<FeeRow>(`UPDATE spot_deposits SET wallet_prompt_id=$2
        WHERE id=$1 AND (wallet_prompt_id=$3 OR wallet_prompt_id=$2) AND tx_hash IS NULL AND verified_at IS NULL RETURNING *`,
        [row.id, promptId, reservedPrompt]);
      started = !!claimed.rowCount;
      row = claimed.rows[0] ?? (await open()).rows[0];
      if (!row || row.id !== id || !matchesAttempt(row)) return idConflict();
    }
    if (action === "release" && row.id === id && !row.tx_hash && !row.verified_at) {
      // New clients release only their own rejected wallet prompt. Older clients own legacy rows.
      const released = await db.query(`DELETE FROM spot_deposits WHERE id=$1 AND tx_hash IS NULL AND verified_at IS NULL
        AND (wallet_prompt_id=$2 OR ($2::uuid IS NULL AND wallet_prompt_id IS NULL)) RETURNING id`, [row.id, promptId ?? null]);
      if (released.rowCount) return res.json({ state: "unpaid", recipient: row.recipient });
      return res.status(409).json({ error: "Payment changed. Check the deposit again." });
    }

    const candidate = hash ?? row.tx_hash;
    if (action === "check" || action === "recover") {
      if (id !== row.id || typeof candidate !== "string" || !/^0x[0-9a-f]{64}$/i.test(candidate))
        return res.status(400).json({ error: "Enter the Arbitrum transaction hash from your wallet." });
      const normalized = candidate.toLowerCase() as Hex;
      const recovering = action === "recover";
      if (!recovering && row.tx_hash && row.tx_hash.toLowerCase() !== normalized) return res.status(409).json({ error: "A different transaction is already recorded. Check your wallet history or contact support." });
      // Persist the hash before contacting the RPC so a timeout or refresh is recoverable.
      if (!row.tx_hash) {
        const updated = await db.query("UPDATE spot_deposits SET tx_hash=$2 WHERE id=$1 AND tx_hash IS NULL AND verified_at IS NULL RETURNING id", [row.id, normalized]);
        if (!updated.rowCount) return res.status(409).json({ error: "Payment changed in another session. Check payment again." });
      }
      const result = await (dependencies?.verify ?? verifyFee)(normalized, row);
      if (recovering && row.tx_hash && row.tx_hash.toLowerCase() !== normalized && result.state !== "confirmed") {
        if (result.state === "pending") return res.status(409).json({ code: "candidate_pending", error: "This transaction hasn’t confirmed yet. Check it again after confirmation." });
        return res.status(422).json({ code: "invalid_candidate", error: "This transaction did not complete this deposit. Check the hash in your wallet activity." });
      }
      if (result.state === "reverted") {
        await db.query("DELETE FROM spot_deposits WHERE id=$1 AND tx_hash=$2 AND verified_at IS NULL", [row.id, normalized]);
        return res.status(422).json({ code: "reverted", error: "The transfer reverted. You can retry your deposit." });
      }
      if (result.state === "invalid") {
        await db.query("UPDATE spot_deposits SET tx_hash=NULL WHERE id=$1 AND tx_hash=$2 AND verified_at IS NULL", [row.id, normalized]);
        return res.status(422).json({ code: "invalid_hash", error: "This transaction does not match your deposit. Enter its hash from your wallet activity." });
      }
      if (result.state === "confirmed") {
        await db.query(`UPDATE spot_deposits SET tx_hash=$2, log_index=$3, transaction_details=$4::jsonb, verified_at=now()
          WHERE id=$1 AND (tx_hash=$2 OR $5::boolean) AND verified_at IS NULL AND request_id IS NULL`,
          [row.id, normalized, result.index, JSON.stringify(result.details), recovering]);
      }
      row = (await open()).rows[0];
      if (!row || !matchesAttempt(row)) return res.status(409).json({ error: "Payment was already used. Check My workspaces." });
    }
    return res.json({ state: row.verified_at ? "paid" : "pending", token: row.verified_at ? submissionToken(row.id) : undefined, id: row.id, recipient: row.recipient, hash: row.tx_hash, tag: row.attempt_tag, promptAvailable: row.wallet_prompt_id === reservedPrompt && !row.tx_hash, started });
  } catch {
    return res.status(503).json({ error: "Payment verification is unavailable. Keep your transaction hash and try again before paying." });
  }
}
