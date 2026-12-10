import type { Pool } from "pg";
import { sendWorkspaceUpdate, WorkspaceNotificationRejected } from "./workspace-update-message.js";

/** Only a definite rejection or an operator-confirmed missing message can enter queued. */
export async function retryQueuedWorkspaceNotification(db: Pool, id: string, attempt: number, send = sendWorkspaceUpdate) {
  const reserved = await db.query<{ affiliate_id: string; product: string; notification_attempts: number }>(
    `UPDATE workspaces SET notification_state='sending', notification_started_at=now(), notification_attempts=notification_attempts+1
     WHERE id=$1 AND status<>'cancelled' AND delivered_at IS NULL
       AND notification_state='queued' AND notification_attempts=$2 AND (product='spot' OR dex_registration_proof IS NOT NULL)
     RETURNING product, COALESCE(affiliate_id,partner_id) AS affiliate_id, notification_attempts`, [id, attempt]);
  if (!reserved.rowCount) return false;
  const row = reserved.rows[0];
  try {
    await send(`${row.product === "spot" ? "Spot" : "Perps"} workspace request · ${row.affiliate_id}\nOpen the workspace to review the verified payment and workspace details.`, id);
  } catch (cause) {
    if (cause instanceof WorkspaceNotificationRejected) {
      await db.query(`UPDATE workspaces SET notification_state='queued'
        WHERE id=$1 AND notification_attempts=$2 AND notification_state='sending'`, [id, row.notification_attempts]);
    }
    throw cause;
  }
  const delivered = await db.query(`UPDATE workspaces SET delivered_at=now(), notification_state='delivered'
    WHERE id=$1 AND notification_attempts=$2 AND notification_state='sending'`, [id, row.notification_attempts]);
  return !!delivered.rowCount;
}
