import { walletPaymentCredit } from "./manual-payment-credits.js";
import { FUNDING_CHAIN_ID } from "../src/config/funding.js";
import type { NextApiResponse } from "next";
import type { Pool } from "pg";
import { quoteSpotFee } from "./spot-fee-quote.js";
import type { FeeRow } from "./spot-deposit-attempt.js";

/** Public transfer details only. An owner signature is required to claim any fee. */
export async function readSpotWalletPayments(db: Pool, owner: string, res: NextApiResponse) {
  const quote = quoteSpotFee(owner);
  const [{ rows }, credit] = await Promise.all([db.query<FeeRow>("SELECT * FROM spot_deposits WHERE credit_grant_id IS NULL AND owner_wallet=$1 ORDER BY verified_at DESC NULLS LAST, created_at DESC", [owner]),
    walletPaymentCredit(db, "spot", owner, FUNDING_CHAIN_ID)]);
  return res.json({ quote, credit, payments: rows.map(row => ({
    requested: row.requested_partner_id ?? row.partner_id, assigned: row.partner_id, recipient: row.recipient, amount: row.amount_raw,
    firstBlock: row.first_block, verified: !!row.verified_at, tag: row.attempt_tag, hash: row.tx_hash, requestId: row.request_id,
    previousPrompt: !row.tx_hash && row.wallet_prompt_id !== "00000000-0000-0000-0000-000000000000",
  })) });
}
