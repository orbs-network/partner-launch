import type { PoolClient } from "pg";
import type { Hash } from "viem";
import { FUNDING_CHAIN_ID, FUNDING_TOKEN_ADDRESS } from "../src/config/funding.js";
import { directSpotFeeTag } from "../src/features/onboarding/spot/direct-spot-fee.js";
import { originalSpotCandidate, type FeeRow } from "./spot-deposit-attempt.js";
import { verifySpotFeeQuote } from "./spot-fee-quote.js";
import { verifyFee } from "./spot-fee-chain.js";
import { PaymentRequired } from "./spot-fee-claim.js";
import { NotificationRequestError } from "./setup-notification.js";
import { fetchSpotConfigDexKeys } from "./spot-config-status.js";

/** Runs inside workspace creation's transaction, after the owner signs the exact hash and details. */
export async function claimDirectSpotFee(db: PoolClient, requestId: string, owner: string, base: string, partnerId: string,
  hash: Hash, tag: Hash | null, quote: unknown, verify = verifyFee) {
  const { rows } = await db.query<FeeRow>(`SELECT * FROM spot_deposits WHERE owner_wallet=$1
    AND (tx_hash=$2 OR attempt_tag=$3 OR (attempt_tag IS NULL AND partner_id=$4))
    ORDER BY (tx_hash=$2) DESC NULLS LAST FOR UPDATE`, [owner, hash, tag, partnerId.toLowerCase()]);
  const existing = rows.find(row => row.tx_hash === hash || (!row.request_id && originalSpotCandidate(base, row.requested_partner_id ?? row.partner_id)));
  if (existing && ((existing.request_id && existing.request_id !== requestId) || (existing.verified_at && existing.tx_hash !== hash) ||
    !originalSpotCandidate(base, existing.requested_partner_id ?? existing.partner_id) ||
    (existing.partner_id && existing.partner_id !== partnerId.toLowerCase()))) {
    throw new PaymentRequired("This deployment fee belongs to another setup. Check My setups.");
  }
  if (!existing?.partner_id && (await fetchSpotConfigDexKeys()).some(id => id.toLowerCase() === partnerId.toLowerCase()))
    throw new NotificationRequestError(409, "This Spot Dex ID was just assigned.", "spot_app_id_taken");
  function quotedTransfer() {
    const terms = verifySpotFeeQuote(owner, quote);
    return { owner_wallet: owner, recipient: terms.recipient.toLowerCase(), amount_raw: terms.amount,
      first_block: "0", attempt_tag: directSpotFeeTag(owner, base) };
  }
  const expected = existing ?? quotedTransfer();
  const result = await verify(hash, expected);
  if (result.state !== "confirmed") throw new PaymentRequired(result.state === "pending"
    ? "Your deployment fee is awaiting chain confirmation. Try submitting your setup again shortly."
    : "This transaction did not pay the deployment fee for this setup. Check your transaction hash.");
  if (existing) {
    // After a direct receipt is claimed, its hash identifies it. Release its draft tag for a later payment.
    await db.query(`UPDATE spot_deposits SET requested_partner_id=CASE
      WHEN partner_id IS NULL AND verified_at IS NOT NULL THEN NULL ELSE requested_partner_id END,
      request_id=$2, partner_id=$3, tx_hash=$4, log_index=$5,
      verified_at=now(), transaction_details=$6 WHERE id=$1`,
      [existing.id, requestId, partnerId.toLowerCase(), hash, result.index, JSON.stringify(result.details)]);
  } else {
    // The transaction log is single-use even when two signed requests arrive concurrently.
    await db.query(`INSERT INTO spot_deposits
      (id,request_id,partner_id,owner_wallet,chain_id,token_address,recipient,amount_raw,first_block,attempt_tag,tx_hash,log_index,verified_at,transaction_details)
      VALUES ($1,$1,$2,$3,$4,$5,$6,$7,0,$8,$9,$10,now(),$11)`,
      [requestId, partnerId.toLowerCase(), owner, FUNDING_CHAIN_ID, FUNDING_TOKEN_ADDRESS.toLowerCase(), expected.recipient,
        expected.amount_raw, expected.attempt_tag, hash, result.index, JSON.stringify(result.details)]);
  }
}
