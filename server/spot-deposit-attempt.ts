import { createHash } from "node:crypto";
import type { Hex } from "viem";
import type { Pool } from "pg";
import { spotAppIdCandidate } from "../src/features/onboarding/spot/app-id.js";
import { submissionToken } from "./spot-fee-claim.js";

export interface FeeRow {
  id: string; wallet_prompt_id: string | null; attempt_tag: Hex | null; request_id: string | null;
  owner_wallet: string; recipient: string; first_block: string; amount_raw: string;
  tx_hash: Hex | null; verified_at: Date | null; partner_id: string | null; requested_partner_id: string | null;
}

export function spotAttemptTag(owner: string, partnerId: string, paymentId: string): Hex {
  return `0x${createHash("sha256").update(JSON.stringify(["spot-fee-v1", owner, partnerId.toLowerCase(), paymentId])).digest("hex")}`;
}

export function findSpotDeposit(db: Pool, partnerId: string, tag: Hex | null, owner: string, signedOwner: boolean) {
  return db.query<FeeRow>(`SELECT * FROM spot_deposits
    WHERE partner_id=$1 OR (requested_partner_id IS NOT NULL AND attempt_tag=$2)
       OR ($3::boolean AND owner_wallet=$4 AND lower(requested_partner_id)=$1 AND verified_at IS NOT NULL AND request_id IS NULL)
    ORDER BY CASE WHEN attempt_tag=$2 THEN 0 WHEN $3::boolean AND owner_wallet=$4 THEN 1 ELSE 2 END, id LIMIT 1`,
    [partnerId.toLowerCase(), tag, signedOwner, owner]);
}

export function paidSpotDeposit(row: FeeRow) {
  const result = { state: "paid", id: row.id, hash: row.tx_hash, token: submissionToken(row.id) };
  const requested = row.requested_partner_id;
  if (!requested || row.partner_id === requested.toLowerCase()) return result;
  // The unique database key is lowercase. Reconstruct the cased public ID
  // with the same bounded numeric suffix used by the availability lookup.
  const stored = row.partner_id;
  if (stored) {
    for (let i = stored.length - 1; i >= 0 && /[0-9]/.test(stored[i]); i--) {
      const candidate = spotAppIdCandidate(requested, stored.slice(i));
      if (candidate.toLowerCase() === stored) return { ...result, assignedPartnerId: candidate };
    }
  }
  throw new Error("Invalid confirmed Spot Partner ID.");
}

/** Restore display casing for a stored lowercase ID, including a suffix that truncated the base. */
export function originalSpotCandidate(base: string, stored: string | null) {
  if (!stored) return;
  if (spotAppIdCandidate(base, "").toLowerCase() === stored.toLowerCase()) return spotAppIdCandidate(base, "");
  for (let i = stored.length - 1; i >= 0 && /[0-9]/.test(stored[i]); i--) {
    const suffix = stored.slice(i);
    const candidate = spotAppIdCandidate(base, suffix);
    if (suffix[0] !== "0" && candidate.toLowerCase() === stored.toLowerCase()) return candidate;
  }
}
