import type { Pool } from "pg";
import type { AdminDeposit, AdminDepositPage } from "../src/features/admin/admin-deposit.js";
import { ADMIN_PAGE_SIZE } from "../src/features/admin/admin-workspace.js";

function feeRows(table: "spot_deposits" | "perps_legacy_payments") {
  return `SELECT id, product, 'fee' AS kind, CASE WHEN verified_at IS NOT NULL THEN 'Verified'
      WHEN tx_hash IS NULL THEN 'Awaiting payment' ELSE 'Unconfirmed' END AS status,
    owner_wallet AS wallet, tx_hash AS hash, chain_id::int AS "chainId", amount_raw / 1000000.0 AS amount,
    COALESCE(verified_at, created_at) AS "recordedAt", NULL::text AS "grantedBy" FROM ${table}
    ${table === "spot_deposits" ? "WHERE credit_grant_id IS NULL" : ""}`;
}

function creditRows(product: "spot" | "perps") {
  return `SELECT id, '${product}', 'credit', CASE WHEN request_id IS NULL THEN 'Available' ELSE 'Applied' END,
    owner_wallet, NULL, chain_id::int, credit_amount_usdc, credit_granted_at, credit_granted_by
    FROM ${product}_deposits WHERE credit_grant_id IS NOT NULL`;
}

export async function listAdminDeposits(db: Pool, page: number, search = ""): Promise<AdminDepositPage> {
  // Migration 026 only created this table on installations with historical Perps fee submissions.
  const legacy = await db.query("SELECT to_regclass('perps_legacy_payments') IS NOT NULL AS present");
  const { rows } = await db.query<AdminDeposit>(`SELECT * FROM (
    ${feeRows("spot_deposits")}
    ${legacy.rows[0].present ? "UNION ALL " + feeRows("perps_legacy_payments") : ""}
    UNION ALL SELECT id, 'perps', CASE WHEN transaction_hash IS NULL THEN 'balance' ELSE 'deposit' END,
      CASE WHEN transaction_hash IS NULL THEN 'Historical' ELSE 'Verified' END, owner_wallet, transaction_hash, chain_id::int,
      (transaction_details->>'amountRaw')::numeric / power(10::numeric, (transaction_details->>'decimals')::int),
      verified_at, NULL FROM perps_deposits WHERE credit_grant_id IS NULL
    UNION ALL ${creditRows("spot")}
    UNION ALL ${creditRows("perps")}
    ) payments
    WHERE $3 = '' OR strpos(lower(concat_ws(' ', product, kind, status, wallet, hash, id, "grantedBy")), lower($3)) > 0
    ORDER BY "recordedAt" DESC, product, kind, id DESC LIMIT $1 OFFSET $2`,
    [ADMIN_PAGE_SIZE + 1, page * ADMIN_PAGE_SIZE, search]);
  return { deposits: rows.slice(0, ADMIN_PAGE_SIZE), hasMore: rows.length > ADMIN_PAGE_SIZE };
}
