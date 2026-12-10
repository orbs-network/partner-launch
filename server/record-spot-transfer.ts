import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { Hash } from "viem";
import type { NextApiResponse } from "next";
import { FUNDING_CHAIN_ID, FUNDING_TOKEN_ADDRESS } from "../src/config/funding.js";
import { directSpotFeeTag } from "../src/features/onboarding/spot/direct-spot-fee.js";
import { originalSpotCandidate, type FeeRow } from "./spot-deposit-attempt.js";
import { verifySpotFeeQuote } from "./spot-fee-quote.js";
import { verifyFee } from "./spot-fee-chain.js";

/** Record only a verified fee. Workspace creation owns the claim and the Dex ID. */
export async function recordSpotTransfer(db: Pool, res: NextApiResponse, owner: string, base: string,
  hash: Hash, tag: Hash | null, quote: unknown, verify = verifyFee) {
  const find = () => db.query<FeeRow>(`SELECT * FROM spot_deposits WHERE owner_wallet=$1 AND credit_grant_id IS NULL
    AND (tx_hash=$2 OR (request_id IS NULL AND (attempt_tag=$3 OR ($3::text IS NULL AND attempt_tag IS NULL AND partner_id=$4))))
    ORDER BY (tx_hash=$2) DESC NULLS LAST LIMIT 1`, [owner, hash, tag, base.toLowerCase()]);
  const previous = (await find()).rows[0];
  const conflict = () => res.status(409).json({ error: "This fee belongs to a different setup. Check your payment details." });
  if (previous && (previous.request_id || previous.attempt_tag !== tag ||
    !originalSpotCandidate(base, previous.requested_partner_id ?? previous.partner_id))) return conflict();
  if (previous?.verified_at) return previous.tx_hash === hash ? res.json({ recorded: true }) : conflict();
  if (!previous && tag !== directSpotFeeTag(owner, base)) return conflict();
  function quotedTransfer() {
    const terms = verifySpotFeeQuote(owner, quote);
    return { owner_wallet: owner, recipient: terms.recipient.toLowerCase(), amount_raw: terms.amount,
      first_block: "0", attempt_tag: tag };
  }
  const expected = previous ?? quotedTransfer();
  const receipt = await verify(hash, expected);
  if (receipt.state === "pending") return res.status(202).json({ pending: true });
  if (receipt.state !== "confirmed") return res.status(422).json({ error: "This transaction did not pay the Spot fee." });
  const details = JSON.stringify(receipt.details);
  const write = previous ? await db.query(`UPDATE spot_deposits SET tx_hash=$2, log_index=$3, verified_at=now(), transaction_details=$4
    WHERE id=$1 AND request_id IS NULL AND verified_at IS NULL`, [previous.id, hash, receipt.index, details])
    : await db.query(`INSERT INTO spot_deposits
      (id, owner_wallet, chain_id, token_address, recipient, amount_raw, first_block, requested_partner_id,
       attempt_tag, tx_hash, log_index, verified_at, transaction_details)
      VALUES ($1,$2,$3,$4,$5,$6,0,$7,$8,$9,$10,now(),$11) ON CONFLICT DO NOTHING`,
      [randomUUID(), owner, FUNDING_CHAIN_ID, FUNDING_TOKEN_ADDRESS.toLowerCase(), expected.recipient, expected.amount_raw,
        base, tag, hash, receipt.index, details]);
  if (!write.rowCount) {
    const stored = (await find()).rows[0];
    if (stored?.tx_hash !== hash || !stored.verified_at) return conflict();
  }
  return res.json({ recorded: true });
}
