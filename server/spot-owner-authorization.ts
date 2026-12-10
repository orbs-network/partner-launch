import { workspaceSubmitted } from "./request-repository.js";
import type { PoolClient } from "pg";

/** The owner is the wallet associated with submission, not the additional app-owner list. */
export async function lockOwnedSpotRequest(database: PoolClient, id: string, owner: string): Promise<(Record<string, unknown> & { partnerId: string | null }) | undefined> {
  const result = await database.query<{ details: Record<string, unknown>; partner_id: string | null; status: string }>(
    `SELECT status, details, partner_id FROM workspaces WHERE id = $1 AND lower(owner_wallet) = lower($2) AND product = 'spot' AND status IN ('pending', 'cancelled') AND ${workspaceSubmitted} FOR UPDATE`,
    [id, owner]);
  const row = result.rows[0];
  return row ? { ...row.details, partnerId: row.partner_id, alreadyCancelled: row.status === "cancelled" } : undefined;
}

export async function cancelOwnedSpotRequest(database: PoolClient, id: string, owner: string): Promise<boolean> {
  const result = await database.query(
    `UPDATE workspaces SET status = 'cancelled' WHERE id = $1 AND lower(owner_wallet) = lower($2) AND product = 'spot' AND status = 'pending' AND ${workspaceSubmitted} RETURNING id`,
    [id, owner]);
  return !!result.rowCount;
}
