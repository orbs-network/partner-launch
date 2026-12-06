import { randomUUID } from "node:crypto";
import type { NextApiRequest, NextApiResponse } from "next";
import type { Hex } from "viem";
import { COLLECT_SPOT_FEE, FUNDING_CHAIN_ID, FUNDING_TOKEN_ADDRESS } from "../src/config/funding.js";
import { requestDatabase } from "./request-database.js";
import { servingOrigin } from "./request-origin.js";
import { partnerIdExists } from "./request-repository.js";
import { allowAttempt } from "./setup-notification.js";
import { authenticateWallet } from "./wallet-session.js";
import { submissionToken } from "./spot-fee-claim.js";
import { feeAmount, feeRecipient, nextFeeBlock, verifyFee } from "./spot-fee-chain.js";

interface FeeRow {
  id: string; request_id: string | null; owner_wallet: string; recipient: string; first_block: string; amount_raw: string; tx_hash: Hex | null; verified_at: Date | null;
}

export async function spotPaymentHandler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).end();
  if (!COLLECT_SPOT_FEE) return res.status(409).json({ error: "Deployment fee collection is paused." });
  const origin = servingOrigin(req);
  if (!origin || req.headers.origin !== origin || (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin")) return res.status(403).end();
  if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json") return res.status(415).end();
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body) || Buffer.byteLength(JSON.stringify(req.body)) > 8192) return res.status(400).json({ error: "Invalid fee request." });
  const { action, address, proof, hash, id, partnerId } = req.body ?? {};
  if (!["status", "start", "check", "release"].includes(action) || typeof address !== "string" || typeof partnerId !== "string" || !/^[\p{L}\p{M}\p{N}]{1,80}$/u.test(partnerId))
    return res.status(400).json({ error: "Invalid fee request." });
  if (!allowAttempt(req, "spot-payment", 30)) return res.status(429).json({ error: "Too many requests. Wait a minute before checking again." });
  try {
    const owner = (await authenticateWallet(req, proof))?.toLowerCase();
    if (!owner || address.toLowerCase() !== owner) return res.status(401).json({ error: "Verify your wallet to check its payment." });
    const db = requestDatabase();
    const open = () => db.query<FeeRow>("SELECT * FROM portal_partner_payments WHERE product='spot' AND owner_wallet=$1 AND partner_id=$2", [owner, partnerId.toLowerCase()]);
    let row = (await open()).rows[0];
    let started = false;
    if (!row && action === "start") {
      if (await partnerIdExists(db, partnerId, "spot")) return res.status(409).json({ error: "A workspace already uses this Partner ID. Check My workspaces." });
      const recipient = feeRecipient().toLowerCase();
      if (recipient === owner) return res.status(400).json({ error: "Use a wallet other than the deployment fee recipient." });
      const feeId = randomUUID();
      submissionToken(feeId); // Check configuration before prompting for funds.
      const result = await db.query<FeeRow>(
        "INSERT INTO portal_partner_payments (id,owner_wallet,recipient,chain_id,token_address,amount_raw,first_block,partner_id,product) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'spot') ON CONFLICT DO NOTHING RETURNING *",
        [feeId,owner,recipient,FUNDING_CHAIN_ID,FUNDING_TOKEN_ADDRESS.toLowerCase(),feeAmount.toString(),(await nextFeeBlock()).toString(),partnerId.toLowerCase()]);
      started = !!result.rowCount;
      row = result.rows[0] ?? (await open()).rows[0];
    }
    if (!row && action === "start") return res.status(409).json({ error: "Another wallet has a payment in progress for this Partner ID. Choose another ID or contact the team." });
    if (!row) return res.json({ state: "unpaid", recipient: feeRecipient() });
    if (row.verified_at) return res.json({ state: "paid", id: row.id, token: submissionToken(row.id) });
    if (action === "release" && row.id === id && !row.tx_hash && !row.verified_at) {
      // Only the client whose wallet explicitly rejected the unsent transfer calls this.
      await db.query("DELETE FROM portal_partner_payments WHERE id=$1 AND tx_hash IS NULL AND verified_at IS NULL", [row.id]);
      return res.json({ state: "unpaid", id: row.id, recipient: row.recipient });
    }

    const candidate = hash ?? row.tx_hash;
    if (action === "check" && candidate) {
      if (id !== row.id || typeof candidate !== "string" || !/^0x[0-9a-f]{64}$/i.test(candidate))
        return res.status(400).json({ error: "Enter the Arbitrum transaction hash from your wallet." });
      const normalized = candidate.toLowerCase() as Hex;
      if (row.tx_hash && row.tx_hash.toLowerCase() !== normalized) return res.status(409).json({ error: "A different transaction is already recorded. Check your wallet history or contact support." });
      // Persist the hash before contacting the RPC so a timeout or refresh is recoverable.
      if (!row.tx_hash) {
        const updated = await db.query("UPDATE portal_partner_payments SET tx_hash=$2 WHERE id=$1 AND tx_hash IS NULL AND verified_at IS NULL RETURNING id", [row.id, normalized]);
        if (!updated.rowCount) return res.status(409).json({ error: "Payment changed in another session. Check payment again." });
      }
      const result = await verifyFee(normalized, row);
      if (result.state === "reverted") {
        await db.query("DELETE FROM portal_partner_payments WHERE id=$1 AND tx_hash=$2 AND verified_at IS NULL", [row.id, normalized]);
        return res.status(422).json({ error: "The transfer reverted. Check payment again before retrying." });
      }
      if (result.state === "invalid") return res.status(422).json({ error: "This transaction does not contain the required payment. Check your wallet history." });
      await db.query(`UPDATE portal_partner_payments SET tx_hash=$2, log_index=$3,
        transaction_details=$4::jsonb, verified_at=CASE WHEN $3::integer IS NULL THEN NULL ELSE now() END
        WHERE id=$1 AND verified_at IS NULL AND request_id IS NULL`, [row.id, normalized, result.state === "confirmed" ? result.index : null, result.state === "confirmed" ? JSON.stringify(result.details) : null]);
      row = (await open()).rows[0];
      if (!row) return res.status(409).json({ error: "Payment was already used. Check My workspaces." });
    }
    return res.json({ state: row.verified_at ? "paid" : "pending", token: row.verified_at ? submissionToken(row.id) : undefined, id: row.id, recipient: row.recipient, hash: row.tx_hash, started });
  } catch {
    return res.status(503).json({ error: "Payment verification is unavailable. Keep your transaction hash and try again before paying." });
  }
}
