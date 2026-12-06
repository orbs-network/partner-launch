import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
type Database = Pool | PoolClient;

export interface NewSetupRequest {
  id: string;
  product: "spot" | "perps";
  accessToken: string;
  details: Record<string, unknown>;
  ownerWallet?: string;
  ownerWallets?: string[];
  partnerId: string | null;
  affiliateId?: string;
}

function tokenHash(token: string): string {
  if (!/^[a-f\d]{64}$/i.test(token)) throw new Error("Invalid request access token.");
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Idempotent only for the same ID, token and exact validated details. */
export async function saveSetupRequest(database: Database, request: NewSetupRequest): Promise<Date | null> {
  if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(request.id)) throw new Error("Invalid request ID.");
  if (request.ownerWallets && (!Array.isArray(request.details.ownerWallets) ||
    JSON.stringify(request.ownerWallets.map(value => value.toLowerCase())) !==
      JSON.stringify(request.details.ownerWallets.map(value => typeof value === "string" ? value.toLowerCase() : null))))
    throw new Error("The request owner wallets changed. Please start a new submission.");
  const requestDetails = { ...request.details };
  if (request.product === "spot" && "spotNetworks" in requestDetails) {
    // A retry must reuse the snapshot from the original attempt, even after a catalog update.
    const previous = await database.query<{ details: Record<string, unknown> }>("SELECT details FROM portal_setup_requests WHERE id = $1 AND access_token_hash = $2", [request.id, tokenHash(request.accessToken)]);
    if (previous.rows[0]) {
      if ("spotNetworks" in previous.rows[0].details) requestDetails.spotNetworks = previous.rows[0].details.spotNetworks;
      else delete requestDetails.spotNetworks;
    }
  }
  // Older requests may already contain the empty array; retain retry compatibility.
  const legacyDetails = { ...requestDetails };
  if (Array.isArray(requestDetails.ownerWallets) && requestDetails.ownerWallets.length === 0) delete requestDetails.ownerWallets;
  const details = requestDetails;
  const result = await database.query<{ delivered_at: Date | null }>(
    `INSERT INTO portal_setup_requests (id, product, access_token_hash, details, owner_wallet, partner_id, affiliate_id)
     VALUES ($1, $2, $3, $4::jsonb, $5, $6, $8)
     ON CONFLICT (id) DO UPDATE SET id = EXCLUDED.id
     WHERE portal_setup_requests.product = EXCLUDED.product
       AND portal_setup_requests.access_token_hash = EXCLUDED.access_token_hash
       AND (portal_setup_requests.details = EXCLUDED.details OR portal_setup_requests.details = $7::jsonb)
       AND (portal_setup_requests.owner_wallet = EXCLUDED.owner_wallet OR
         (portal_setup_requests.owner_wallet IS NULL AND EXCLUDED.owner_wallet IS NULL))
       AND (portal_setup_requests.partner_id = EXCLUDED.partner_id OR
         (portal_setup_requests.partner_id IS NULL AND EXCLUDED.partner_id IS NULL))
       AND (portal_setup_requests.affiliate_id = EXCLUDED.affiliate_id OR
         (portal_setup_requests.affiliate_id IS NULL AND EXCLUDED.affiliate_id IS NULL))
     RETURNING delivered_at`,
    [request.id, request.product, tokenHash(request.accessToken), JSON.stringify(details), request.ownerWallet?.toLowerCase() ?? null, request.partnerId, JSON.stringify(legacyDetails), request.affiliateId ?? null],
  );
  if (!result.rowCount) throw new Error("The request changed. Please start a new submission.");
  return result.rows[0].delivered_at;
}

/** IDs are unique within each product and remain reserved after cancellation. */
export async function partnerIdExists(database: Database, partnerId: string, product: NewSetupRequest["product"]): Promise<boolean> {
  const result = await database.query("SELECT 1 FROM portal_setup_requests WHERE product = $1 AND lower(partner_id) = lower($2) LIMIT 1", [product, partnerId]);
  return !!result.rowCount;
}

/** Perps submission verifies the Dex ID against this wallet on the workspace network. */
export async function getPerpsAffiliateOwner(database: Database, affiliateId: string, chainId: number): Promise<string | undefined> {
  const result = await database.query<{ owner_wallet: string }>(
    `SELECT owner_wallet FROM portal_setup_requests
     WHERE product = 'perps' AND lower(affiliate_id) = lower($1)
       AND details->'chainIds' = jsonb_build_array($2::bigint)
       AND delivered_at IS NOT NULL AND status <> 'cancelled' AND owner_wallet IS NOT NULL`,
    [affiliateId, chainId],
  );
  return result.rows[0]?.owner_wallet;
}

/** Return only display fields for this authenticated owner, never private contact or token hashes. */
export async function listWalletRequests(database: Pool, address: string) {
  const result = await database.query<{
    id: string; product: "spot" | "perps"; details: Record<string, unknown>; status: string; created_at: Date; owner_wallet: string | null; partner_id: string | null; affiliate_id: string | null;
  }>(
    `SELECT id, product, details, status, created_at, owner_wallet, partner_id, affiliate_id FROM portal_setup_requests
     WHERE lower(owner_wallet) = lower($1) AND delivered_at IS NOT NULL AND status <> 'cancelled'
     ORDER BY created_at DESC`, [address],
  );
  return result.rows.map(row => {
    const details = row.details;
    const depositTxHash = details.depositTxHash ?? details.reportedDepositTxHash;
    return {
      id: row.id, kind: row.product, status: row.product === "perps" ? "created" : row.status, appName: details.appName,
      savedAt: new Date(row.created_at).toISOString(), ...(typeof details.workspaceVersion === "number" ? { workspaceVersion: details.workspaceVersion } : {}), ...(typeof details.approvalRevision === "number" ? { approvalRevision: details.approvalRevision } : {}), ...(details.pendingEdit ? { pendingEdit: details.pendingEdit } : {}), ownerWallets: [...new Set([...(row.owner_wallet ? [row.owner_wallet] : []),
        ...(Array.isArray(details.ownerWallets) ? details.ownerWallets.filter((value): value is string => typeof value === "string") : [])].map(value => value.toLowerCase()))],
      ...(row.product === "spot" ? { feesWallet: details.feesWallet, ...(details.spotNetworks !== undefined ? { spotNetworks: details.spotNetworks } : {}), ...(details.integrationMode === "ui" || details.integrationMode === "existing" ? { integrationMode: details.integrationMode } : {}), ...(typeof details.tradingFeeTenthsBps === "number" ? { tradingFeeTenthsBps: details.tradingFeeTenthsBps } : {}), ...(row.partner_id ? { partnerId: row.partner_id } : {}), ...(details.dexUrl ? { dexUrl: details.dexUrl } : {}) } : {
        ...(row.affiliate_id ? { affiliateId: row.affiliate_id } : {}), partnerId: row.affiliate_id ? "global" : typeof details.partnerId === "string" ? details.partnerId : row.partner_id ?? "global", chainIds: details.chainIds, revenueWallet: details.revenueWallet,
        ...(typeof depositTxHash === "string" && Number.isSafeInteger(details.depositChainId) ? { depositTxHash, depositChainId: details.depositChainId } : {}),
        ...(typeof details.appUrl === "string" && details.appUrl ? { appUrl: details.appUrl } : {}),
        appUrlVersion: Number.isSafeInteger(details.appUrlVersion) && Number(details.appUrlVersion) >= 0 ? details.appUrlVersion : 0,
        ...(details.integrationMode === "ui" || details.integrationMode === "api" ? { integrationMode: details.integrationMode } : {}),
        ...(typeof details.builderFeeTenthsBps === "number" ? { builderFeeTenthsBps: details.builderFeeTenthsBps } : {}),
      }),
    };
  });
}

/** Only a delivered request is visible for administrative review. */
export async function markRequestDelivered(database: Database, id: string, token: string): Promise<Date> {
  const result = await database.query<{ delivered_at: Date }>(
    `UPDATE portal_setup_requests SET delivered_at = COALESCE(delivered_at, now()),
       status = CASE WHEN product = 'perps' AND status = 'pending' THEN 'approved' ELSE status END,
       approved_at = CASE WHEN product = 'perps' AND status = 'pending' THEN now() ELSE approved_at END,
       approved_by = CASE WHEN product = 'perps' AND status = 'pending' THEN 'automatic' ELSE approved_by END
     WHERE id = $1 AND access_token_hash = $2 RETURNING delivered_at`,
    [id, tokenHash(token)],
  );
  if (!result.rows[0]) throw new Error("Request delivery could not be saved.");
  return result.rows[0].delivered_at;
}

/** Public status lookup requires the caller's unguessable request token. */
export async function getRequestStatus(database: Database, id: string, token: string): Promise<string | undefined> {
  const result = await database.query<{ status: string }>(
    "SELECT CASE WHEN product = 'perps' AND status <> 'cancelled' THEN 'created' ELSE status END AS status FROM portal_setup_requests WHERE id = $1 AND access_token_hash = $2 AND delivered_at IS NOT NULL",
    [id, tokenHash(token)],
  );
  return result.rows[0]?.status;
}

export async function listReviewRequests(database: Pool) {
  const result = await database.query(
    "SELECT id, product, details, partner_id, owner_wallet, CASE WHEN product = 'perps' AND status <> 'cancelled' THEN 'created' ELSE status END AS status, created_at, approved_at, approved_by FROM portal_setup_requests WHERE delivered_at IS NOT NULL ORDER BY created_at DESC",
  );
  return result.rows;
}

/** Approve the current delivered request only if it has not changed since review. */
export async function approveSetupRequest(database: Pool, id: string, admin: string, expectedVersion?: number): Promise<boolean> {
  const selected = await database.query<{ details: Record<string, unknown>; product: string; status: string }>(
    "SELECT details, product, status, partner_id FROM portal_setup_requests WHERE id = $1 AND delivered_at IS NOT NULL", [id]);
  const row = selected.rows[0];
  if (row?.product !== "spot") return false;
  const version = Number(row.details.workspaceVersion ?? 0);
  if (!Number.isSafeInteger(version) || (expectedVersion !== undefined && expectedVersion !== version)) return false;
  const result = await database.query(
    "UPDATE portal_setup_requests SET status = 'approved', approved_at = now(), approved_by = $2 WHERE id = $1 AND product = 'spot' AND status = 'pending' AND delivered_at IS NOT NULL AND COALESCE(details->>'workspaceVersion', '0') = $3 RETURNING id",
    [id, admin.toLowerCase(), String(version)],
  );
  return !!result.rowCount;
}
