import { workspaceSubmitted } from "./request-repository.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool, PoolClient } from "pg";
import { isRecord } from "../src/features/onboarding/terms-policy.js";
import { requestDatabase } from "./request-database.js";
import { NotificationRequestError, setupNotificationHandler } from "./setup-notification.js";
import { authenticateWallet } from "./wallet-session.js";
import { removalToken, setRemovalCookie } from "./workspace-removal-cookie.js";
import { createHash } from "node:crypto";

export function cancelPartnershipHandler(request: IncomingMessage, response: ServerResponse, database?: Pool) {
  let transaction: PoolClient | undefined;
  let committed = false;
  let removedId: string;
  const notification = { text: "", submittedAt: new Date().toISOString() };
  return setupNotificationHandler(request, response, {
    unavailable: "Cancellation is temporarily unavailable. Please try again.",
    prepare: () => notification,
    async authorize(body, incoming) {
      if (!isRecord(body) || typeof body.requestId !== "string" ||
        !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(body.requestId) ||
        (body.product !== "spot" && body.product !== "perps") || typeof body.confirmationName !== "string" || !body.confirmationName || body.confirmationName.length > 80) throw new NotificationRequestError(400, "Enter the exact app name and try again.");
      if (typeof body.address !== "string" || !/^0x[0-9a-f]{40}$/i.test(body.address)) throw new NotificationRequestError(400, "Reconnect your owner wallet and try again.");
      try {
        const db = database ?? requestDatabase();
        const token = removalToken(incoming, body.requestId);
        const owner = body.address.toLowerCase();
        const session = await authenticateWallet(incoming, body.proof);
        const ownerSession = session?.toLowerCase() === owner;
        if (!token && !ownerSession) throw new NotificationRequestError(401, "Sign in with the owner wallet, then try cancelling again.");
        transaction = await db.connect();
        await transaction.query("BEGIN");
        const deleted = await transaction.query(
          `SELECT status, partner_id, affiliate_id, details FROM workspaces WHERE id = $1 AND product = $2 AND lower(owner_wallet) = $3
           AND ($4::boolean OR (access_token_hash = $5 AND COALESCE(details->>'unsignedSubmission', 'false') <> 'true'))
           AND ${workspaceSubmitted} AND status IN ('pending', 'approved', 'cancelled') AND details->>'appName' = $6 FOR UPDATE`,
          [body.requestId, body.product, owner, ownerSession, token ? createHash("sha256").update(token).digest("hex") : null, body.confirmationName]);
        removedId = body.requestId;
        const row = deleted.rows[0];
        if (!row) throw new NotificationRequestError(403, "Refresh My setups and check that you’re using the owner wallet.");
        if (row.status === "cancelled") return "already_cancelled";
        await transaction.query("UPDATE workspaces SET status='cancelled', approved_at=NULL, approved_by=NULL WHERE id=$1", [removedId]);
        notification.text = [`${body.product === "spot" ? "Spot" : "Perps"} partnership cancellation`,
          `DEX name: ${row.details.appName}`, `${body.product === "spot" ? "Partner" : "Affiliate"} ID: ${body.product === "spot" ? row.partner_id ?? body.requestId : row.affiliate_id ?? body.requestId}`,
          `Workspace: ${body.requestId}`, `Owner wallet: ${owner}`].join("\n");
      } catch (error) {
        if (error instanceof NotificationRequestError) throw error;
        throw new NotificationRequestError(503, "Setup storage is unavailable. Try cancelling again shortly.");
      }
    },
    async afterDelivery() {
      await transaction!.query("COMMIT");
      committed = true;
      setRemovalCookie(request, response, removedId, "");
    },
    async finalize() {
      if (transaction && !committed) await transaction.query("ROLLBACK").catch(() => {});
      transaction?.release();
    },
  });
}
