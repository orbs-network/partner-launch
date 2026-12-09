import { sendWorkspaceUpdate, WorkspaceNotificationRejected } from "./workspace-update-message.js";
import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type { WalletRequestRow } from "./request-repository.js";

type Change = { kind: "cancel" } | { kind: "edit"; details: Record<string, unknown>; partnerId?: string | null };
export class WorkspaceChangePending extends Error {}

/** Called after authorization, while the workspace is locked. Only public workspace fields are staged. */
export async function stageWorkspaceChange(db: PoolClient, workspace: string, version: number, change: Change) {
  const id = randomUUID();
  const saved = await db.query(`UPDATE workspaces SET pending_change=$2::jsonb
    WHERE id=$1 AND pending_change IS NULL AND COALESCE(details->>'workspaceVersion','0')=$3`,
    [workspace, JSON.stringify({ ...change, id, version, startedAt: new Date().toISOString() }), String(version)]);
  if (!saved.rowCount) throw new WorkspaceChangePending("A workspace change is awaiting confirmation. Ask the team to check delivery before retrying.");
  return id;
}

/** Apply an acknowledged operation once. Older callbacks cannot apply a newer operation. */
export async function resolveWorkspaceChange(db: Pool | PoolClient, workspace: string, id: string, delivered: boolean, admin = false) {
  const result = await db.query<WalletRequestRow>(`UPDATE workspaces SET
    details = CASE WHEN $3::boolean AND pending_change->>'kind'='edit' THEN pending_change->'details' ELSE details END,
    partner_id = CASE WHEN $3::boolean AND product='spot' THEN COALESCE(partner_id,pending_change->>'partnerId') ELSE partner_id END,
    status = CASE WHEN $3::boolean AND pending_change->>'kind'='cancel' THEN 'cancelled' ELSE status END,
    approved_at = CASE WHEN $3::boolean AND pending_change->>'kind'='cancel' THEN NULL ELSE approved_at END,
    approved_by = CASE WHEN $3::boolean AND pending_change->>'kind'='cancel' THEN NULL ELSE approved_by END,
    pending_change = NULL
    WHERE id=$1 AND pending_change->>'id'=$2 AND
      ($4::timestamptz IS NULL OR (pending_change->>'startedAt')::timestamptz < $4)
      AND ($3::boolean = false OR COALESCE(details->>'workspaceVersion','0')=pending_change->>'version')
    RETURNING id, product, details, status, created_at, owner_wallet, partner_id, affiliate_id,
      dex_registration_proof->'message'->>'timestamp' AS signed_at`, [workspace, id, delivered, admin ? new Date(Date.now() - 60_000) : null]);
  return result.rows[0];
}

export async function deliverWorkspaceEdit(db: Pool, workspace: string, change: string, text: string) {
  try { await sendWorkspaceUpdate(text + "\nChange ID: " + change, workspace); }
  catch (error) {
    if (error instanceof WorkspaceNotificationRejected) await resolveWorkspaceChange(db, workspace, change, false);
    throw error;
  }
  const updated = await resolveWorkspaceChange(db, workspace, change, true);
  if (!updated) throw new Error("Workspace changed during delivery.");
  return updated;
}
