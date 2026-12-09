import type { PoolClient } from "pg";
import type { NewSetupRequest } from "./request-repository.js";

export class PerpsWorkspaceExistsError extends Error {}

/** Serialize all new Perps submissions for a wallet until delivery and storage commit. */
export async function lockPerpsWorkspace(client: PoolClient, request: NewSetupRequest): Promise<void> {
  if (request.product !== "perps" || !request.ownerWallet) return;
  const owner = request.ownerWallet.toLowerCase();
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`perps-workspace:${owner}`]);
  const existing = await client.query(
    "SELECT 1, notification_state, delivered_at FROM workspaces WHERE product = 'perps' AND lower(owner_wallet) = $1 AND status <> 'cancelled' AND id <> $2 LIMIT 1",
    [owner, request.id],
  );
  if (existing.rows[0] && !existing.rows[0].delivered_at) throw new PerpsWorkspaceExistsError("Your earlier workspace is awaiting notification. Ask the team to complete delivery from the admin workspace.");
  if (existing.rowCount) throw new PerpsWorkspaceExistsError("This wallet already has a Perps workspace. Open it from My workspaces.");
}
