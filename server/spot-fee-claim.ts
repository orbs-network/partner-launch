import { createHmac } from "node:crypto";
import type { PoolClient } from "pg";
import type { NewSetupRequest } from "./request-repository.js";

export function submissionToken(id: string) {
  const key = process.env.SPOT_PAYMENT_RECEIPT_KEY;
  if (!key || !/^[a-f0-9]{64}$/i.test(key)) throw new Error("Payment receipt key is not configured.");
  return createHmac("sha256", Buffer.from(key, "hex")).update("spot-fee:" + id).digest("hex");
}

export class PaymentRequired extends Error {}
export async function claimSpotFee(db: PoolClient, record: NewSetupRequest) {
  if (!record.partnerId || record.accessToken !== submissionToken(record.id)) throw new PaymentRequired("Verify your payment with the setup owner wallet.");
  const claimed = await db.query(`UPDATE portal_partner_payments SET request_id=$1
    WHERE product='spot' AND id=$1 AND owner_wallet=$2 AND partner_id=$3 AND verified_at IS NOT NULL
    AND (request_id IS NULL OR request_id=$1) RETURNING id`,
    [record.id, record.ownerWallet?.toLowerCase(), record.partnerId.toLowerCase()]);
  if (!claimed.rowCount) throw new PaymentRequired("Verify the 100 USDC payment for this Spot Partner ID before submitting.");
}
