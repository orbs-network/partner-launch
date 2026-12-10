import { verifyFee } from "./spot-fee-chain.js";
import type { FeeRow } from "./spot-deposit-attempt.js";
import { createHmac } from "node:crypto";
import type { PoolClient } from "pg";
import type { NewSetupRequest } from "./request-repository.js";

export function spotReceiptKey() {
  const key = process.env.SPOT_PAYMENT_RECEIPT_KEY;
  if (!key || !/^[a-f0-9]{64}$/i.test(key)) throw new Error("Payment receipt key is not configured.");
  return Buffer.from(key, "hex");
}

export function submissionToken(id: string) {
  return createHmac("sha256", spotReceiptKey()).update("spot-fee:" + id).digest("hex");
}

export class PaymentRequired extends Error {}
export async function claimSpotFee(db: PoolClient, record: NewSetupRequest, verify = verifyFee) {
  if (!record.partnerId || record.accessToken !== submissionToken(record.id)) throw new PaymentRequired("Verify your payment with the setup owner wallet.");
  const claimed = await db.query<FeeRow>(`UPDATE spot_deposits SET request_id=$1
    WHERE id=$1 AND owner_wallet=$2 AND partner_id=$3 AND verified_at IS NOT NULL
    AND (request_id IS NULL OR request_id=$1) RETURNING *`,
    [record.id, record.ownerWallet?.toLowerCase(), record.partnerId.toLowerCase()]);
  if (!claimed.rowCount) throw new PaymentRequired("Verify the Spot deployment fee for this Dex ID before submitting.");
  const row = claimed.rows[0];
  if (!row.tx_hash || (await verify(row.tx_hash, row)).state !== "confirmed")
    throw new PaymentRequired("The payment is awaiting canonical chain confirmation. Check the transaction before submitting again.");
  return row;
}
