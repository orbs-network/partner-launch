import type { NextApiResponse } from "next";
import type { Pool } from "pg";
import { isHex, type Address } from "viem";
import { FUNDING_CHAIN_ID } from "../src/config/funding.js";
import { spotFeeRecoveryMessage } from "../src/features/onboarding/spot/spot-fee-recovery-message.js";
import { isRecord } from "../src/features/onboarding/terms-policy.js";
import { originalSpotCandidate, paidSpotDeposit, spotAttemptTag, type FeeRow } from "./spot-deposit-attempt.js";
import { verifyWalletMessage } from "./verify-wallet-signature.js";

export async function lookupSpotFee(db: Pool, res: NextApiResponse, address: Address, base: string,
  paymentId: string, origin: string, signedOwner: boolean, recovery: unknown) {
  const owner = address.toLowerCase();
  const { rows } = await db.query<FeeRow>(`SELECT * FROM spot_deposits WHERE owner_wallet=$1
    AND verified_at IS NOT NULL AND request_id IS NULL ORDER BY verified_at DESC`, [owner]);
  for (const row of rows) {
    const requestedPartnerId = originalSpotCandidate(base, row.requested_partner_id ?? row.partner_id);
    const assignedPartnerId = requestedPartnerId && originalSpotCandidate(requestedPartnerId, row.partner_id);
    if (!requestedPartnerId || !assignedPartnerId || !row.tx_hash) continue;
    // The original private draft can already read this receipt through payment status.
    const originalDraft = row.attempt_tag ? row.attempt_tag === spotAttemptTag(owner, requestedPartnerId, paymentId) : row.id === paymentId;
    if (!signedOwner && !originalDraft) {
      if (recovery === undefined) return res.json({ state: "verify", hash: row.tx_hash, requestedPartnerId, assignedPartnerId });
      if (!isRecord(recovery) || recovery.hash !== row.tx_hash || typeof recovery.issuedAt !== "string" || !isHex(recovery.signature))
        return res.status(403).json({ error: "Verify your earlier Spot payment and try again." });
      const issued = Date.parse(recovery.issuedAt);
      if (!Number.isFinite(issued) || issued > Date.now() + 30_000 || Date.now() - issued > 5 * 60_000)
        return res.status(403).json({ error: "Fee recovery expired. Try again." });
      const message = spotFeeRecoveryMessage({ address, origin, partnerId: assignedPartnerId, hash: row.tx_hash, paymentId, issuedAt: recovery.issuedAt });
      if (!await verifyWalletMessage(address, message, recovery.signature, FUNDING_CHAIN_ID))
        return res.status(403).json({ error: "Verify your earlier Spot payment with its owner wallet." });
    }
    return res.json({ ...paidSpotDeposit(row), requestedPartnerId, assignedPartnerId });
  }
  if (recovery !== undefined) return res.status(409).json({ error: "The earlier payment changed. Check your workspace before paying." });
  return res.json({ state: "unpaid" });
}
