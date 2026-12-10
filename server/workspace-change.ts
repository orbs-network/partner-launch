import type { PoolClient } from "pg";
import { spotFeeHashColumn, type WalletRequestRow } from "./request-repository.js";
import { sendWorkspaceUpdate } from "./workspace-update-message.js";

/** Caller holds the authorized workspace row lock and commits after delivery. */
export async function deliverWorkspaceEdit(db: PoolClient, id: string, details: Record<string, unknown>, text: string, partnerId?: string | null) {
  const result = await db.query<WalletRequestRow>(`UPDATE workspaces SET details=$2::jsonb,
    partner_id=CASE WHEN product='spot' THEN COALESCE(partner_id,$3) ELSE partner_id END
    WHERE id=$1 RETURNING id, product, details, status, created_at, owner_wallet, partner_id, affiliate_id,
    ${spotFeeHashColumn}, dex_registration_proof->'message'->>'timestamp' AS signed_at`, [id, JSON.stringify(details), partnerId ?? null]);
  if (!result.rowCount) throw new Error("Setup unavailable.");
  await sendWorkspaceUpdate(text, id);
  return result.rows[0];
}
