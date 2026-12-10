import { workspaceSubmitted } from "./request-repository.js";
import type { Pool } from "pg";
import { ADMIN_PAGE_SIZE, type AdminWorkspace, type AdminWorkspaceDetail, type AdminWorkspacePage } from "../src/features/admin/admin-workspace.js";

const reviewable = `(${workspaceSubmitted} OR notification_state IS NOT NULL)`;

const directoryColumns = `id, product, COALESCE(NULLIF(details->>'appName', ''), 'Unnamed DEX') AS name,
       status, details @> '{"reviewOnly":true}' AS "reviewOnly",
       details->>'claimedWallet' AS "claimedWallet", details->>'requestedPartnerId' AS "requestedPartnerId",
       created_at AS "createdAt", owner_wallet AS owner, COALESCE(partner_id, details->>'partnerId') AS "partnerId",
       COALESCE(affiliate_id, details->>'affiliateId') AS "affiliateId",
       COALESCE(details->>'appUrl', details->>'dexUrl') AS website, details->>'integrationMode' AS integration,
       COALESCE(details->'chainIds', '[]'::jsonb) AS "chainIds"`;

/** Project only directory fields. Include cancelled workspaces in the history. */
export async function listAdminWorkspaces(database: Pool, page: number, search: string): Promise<AdminWorkspacePage> {
  const { rows } = await database.query<AdminWorkspace>(
    `SELECT ${directoryColumns}
     FROM workspaces
     WHERE ${reviewable} AND ($1::text = '' OR
       strpos(lower(concat_ws(' ', details->>'appName', affiliate_id, details->>'affiliateId', partner_id, details->>'partnerId', details->>'requestedPartnerId', details->>'claimedWallet', owner_wallet)), lower($1)) > 0)
     ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`,
    [search, ADMIN_PAGE_SIZE + 1, page * ADMIN_PAGE_SIZE],
  );
  return { workspaces: rows.slice(0, ADMIN_PAGE_SIZE), hasMore: rows.length > ADMIN_PAGE_SIZE };
}

export async function getAdminWorkspace(database: Pool, id: string): Promise<AdminWorkspaceDetail | undefined> {
  const { rows } = await database.query<AdminWorkspaceDetail>(
    `SELECT ${directoryColumns}, delivered_at AS "deliveredAt", COALESCE((details->>'workspaceVersion')::integer, 0) AS version,
       notification_attempts AS "notificationAttempt",
       CASE WHEN details @> '{"notificationSkipped":true}' THEN 'skipped' ELSE notification_state END AS "notificationState",
       (notification_started_at < now() - interval '1 minute') AS "canReconcile", approved_at AS "approvedAt", approved_by AS "approvedBy",
       COALESCE(details->>'feesWallet', details->>'revenueWallet') AS "revenueWallet",
       COALESCE(details->'ownerWallets', '[]'::jsonb) AS owners, details->'spotNetworks' AS "spotNetworks",
       COALESCE(details->'tradingFeeTenthsBps', details->'builderFeeTenthsBps') AS fee, details->>'policyVersion' AS "policyVersion",
       CASE WHEN product = 'perps' AND dex_registration_proof->>'primaryType' = 'RegisterSubpartner' THEN
         json_build_object('user', dex_registration_proof->'message'->'user',
           'partnerId', dex_registration_proof->'message'->'partnerId', 'code', dex_registration_proof->'message'->'code',
           'feeTenthsBps', dex_registration_proof->'message'->'feeTenthsBps', 'timestamp', dex_registration_proof->'message'->'timestamp',
           'signature', dex_registration_proof->'signature') END AS registration,
       details->>'manualCreditId' IS NOT NULL AS "manualCredit",
       COALESCE(payment.tx_hash, details->>'depositTxHash', details->>'reportedDepositTxHash') AS "depositHash",
       COALESCE(to_jsonb(payment.chain_id), details->'depositChainId') AS "depositChain",
       COALESCE(payment.amount_raw / 1000000.0, perps.amount)::text AS "depositAmountUsdc"
     FROM workspaces
     LEFT JOIN LATERAL (SELECT tx_hash, chain_id, amount_raw FROM spot_deposits
       WHERE request_id = workspaces.id AND verified_at IS NOT NULL) payment ON true
     LEFT JOIN LATERAL (SELECT (transaction_details->>'amountRaw')::numeric /
         power(10::numeric, (transaction_details->>'decimals')::integer) AS amount
       FROM perps_deposits
       WHERE workspaces.product = 'perps' AND owner_wallet = lower(workspaces.owner_wallet)
         AND chain_id::text = details->>'depositChainId'
         AND transaction_hash = lower(COALESCE(details->>'depositTxHash', details->>'reportedDepositTxHash'))
     ) perps ON true
     WHERE id = $1 AND ${reviewable}`, [id],
  );
  return rows[0];
}
