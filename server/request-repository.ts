import { SUBPARTNER_WINDOW_MS } from "../src/features/onboarding/subpartner-registration.js";
import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
type Database = Pool | PoolClient;

export class SetupAttemptChangedError extends Error {}

export const workspaceSubmitted = `(delivered_at IS NOT NULL OR details @> '{"notificationSkipped":true}')`;

export const publicWorkspaceStatus = `CASE WHEN product = 'perps' AND status <> 'cancelled' AND NOT (details @> '{"reviewOnly":true}') THEN 'created' ELSE status END`;

/** Approval and signature renewal can use the original receipt after submission. */
export const hasPerpsFundingForReview = `(verified_funding IN ('deposit', 'manual_credit') OR EXISTS (
  SELECT 1 FROM perps_deposits d WHERE d.owner_wallet = workspaces.owner_wallet
    AND d.chain_id::text = workspaces.details->'chainIds'->>0
    AND d.credit_grant_id IS NULL AND d.verified_at IS NOT NULL AND d.transaction_hash IS NOT NULL
    AND (workspaces.details->>'reportedDepositTxHash' IS NULL OR d.transaction_hash = workspaces.details->>'reportedDepositTxHash')
))`;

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
export async function saveSetupRequest(database: Database, request: NewSetupRequest) {
  if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(request.id)) throw new Error("Invalid request ID.");
  if (request.ownerWallets && (!Array.isArray(request.details.ownerWallets) ||
    JSON.stringify(request.ownerWallets.map(value => value.toLowerCase())) !==
      JSON.stringify(request.details.ownerWallets.map(value => typeof value === "string" ? value.toLowerCase() : null))))
    throw new Error("The request owner wallets changed. Please start a new submission.");
  const requestDetails = { ...request.details };
  if (request.product === "spot" && "spotNetworks" in requestDetails) {
    // A retry must reuse the snapshot from the original attempt, even after a catalog update.
    const previous = await database.query<{ details: Record<string, unknown> }>("SELECT details FROM workspaces WHERE id = $1 AND access_token_hash = $2", [request.id, tokenHash(request.accessToken)]);
    if (previous.rows[0]) {
      if (!("policyVersion" in previous.rows[0].details)) delete requestDetails.policyVersion;
      if ("spotNetworks" in previous.rows[0].details) requestDetails.spotNetworks = previous.rows[0].details.spotNetworks;
      else delete requestDetails.spotNetworks;
    }
  }
  // Older requests may already contain the empty array; retain retry compatibility.
  const legacyDetails = { ...requestDetails };
  if (Array.isArray(requestDetails.ownerWallets) && requestDetails.ownerWallets.length === 0) delete requestDetails.ownerWallets;
  const details = requestDetails;
  const result = await database.query<{ created_at: Date; delivered_at: Date | null; notification_state: string | null; notification_skipped: boolean }>(
    `INSERT INTO workspaces (id, product, access_token_hash, details, owner_wallet, partner_id, affiliate_id)
     VALUES ($1, $2, $3, $4::jsonb, $5, $6, $8)
     ON CONFLICT (id) DO UPDATE SET id = EXCLUDED.id
     WHERE workspaces.status <> 'cancelled' AND workspaces.product = EXCLUDED.product
       AND workspaces.access_token_hash = EXCLUDED.access_token_hash
       AND (workspaces.details - 'verifiedDeposit' - 'notificationSkipped') IN (EXCLUDED.details, $7::jsonb)
       AND (workspaces.owner_wallet = EXCLUDED.owner_wallet OR
         (workspaces.owner_wallet IS NULL AND EXCLUDED.owner_wallet IS NULL))
       AND (workspaces.partner_id = EXCLUDED.partner_id OR
         (workspaces.partner_id IS NULL AND EXCLUDED.partner_id IS NULL))
       AND (workspaces.affiliate_id = EXCLUDED.affiliate_id OR
         (workspaces.affiliate_id IS NULL AND EXCLUDED.affiliate_id IS NULL))
     RETURNING created_at, delivered_at, notification_state, details @> '{"notificationSkipped":true}' AS notification_skipped`,
    [request.id, request.product, tokenHash(request.accessToken), JSON.stringify(details), request.ownerWallet?.toLowerCase() ?? null, request.partnerId, JSON.stringify(legacyDetails), request.affiliateId ?? null],
  );
  if (!result.rowCount) throw new SetupAttemptChangedError("The request changed. Please start a new submission.");
  return result.rows[0];
}

/** IDs are unique within each product and remain reserved after cancellation. */
export async function partnerIdExists(database: Database, partnerId: string, product: NewSetupRequest["product"]): Promise<boolean> {
  const result = await database.query("SELECT 1 FROM workspaces WHERE product = $1 AND lower(partner_id) = lower($2) LIMIT 1", [product, partnerId]);
  return !!result.rowCount;
}

/** Perps submission verifies the Dex ID against this wallet on the workspace network. */
export async function getPerpsAffiliateOwner(database: Database, affiliateId: string, chainId: number): Promise<string | undefined> {
  const result = await database.query<{ owner_wallet: string }>(
    `SELECT owner_wallet FROM workspaces
     WHERE product = 'perps' AND lower(affiliate_id) = lower($1)
       AND details->'chainIds' = jsonb_build_array($2::bigint)
       AND ${workspaceSubmitted} AND status <> 'cancelled' AND owner_wallet IS NOT NULL`,
    [affiliateId, chainId],
  );
  return result.rows[0]?.owner_wallet;
}

export const spotFeeHashColumn = `(SELECT tx_hash FROM spot_deposits
  WHERE request_id = workspaces.id AND verified_at IS NOT NULL AND tx_hash IS NOT NULL) AS fee_tx_hash`;

export interface WalletRequestRow {
  fee_tx_hash?: string | null;
  id: string;
  product: "spot" | "perps";
  details: Record<string, unknown>;
  status: string;
  created_at: Date;
  owner_wallet: string | null;
  partner_id: string | null;
  affiliate_id: string | null;
  delivery_pending?: boolean;
  signed_at?: string | null;
}

export function walletRequestSummary(row: WalletRequestRow) {
  const details = row.details;
  const reviewOnly = row.product === "perps" && details.reviewOnly === true;
  const verified = details.verifiedDeposit;
  const depositTxHash = details.depositTxHash ?? details.reportedDepositTxHash ??
    (verified && typeof verified === "object" && "hash" in verified ? verified.hash : undefined);
  const depositChainId = details.depositChainId ??
    (verified && typeof verified === "object" && "chainId" in verified ? verified.chainId : undefined);
  return {
    id: row.id, kind: row.product, ...(details.notificationSkipped === true ? { notificationSkipped: true } : {}), ...(row.delivery_pending ? { deliveryPending: true } : {}), status: row.product === "perps" && !reviewOnly && row.status !== "cancelled" ? "created" : row.status, appName: details.appName,
    ...(reviewOnly ? { reviewOnly: true } : {}),
    ...(row.signed_at ? { registrationExpiresAt: Number(row.signed_at) + SUBPARTNER_WINDOW_MS, registrationFee: details.builderFeeTenthsBps } : {}),
    savedAt: new Date(row.created_at).toISOString(), ...(typeof details.workspaceVersion === "number" ? { workspaceVersion: details.workspaceVersion } : {}), ...(typeof details.approvalRevision === "number" ? { approvalRevision: details.approvalRevision } : {}), ...(details.pendingEdit ? { hasPendingEdit: true } : {}), ownerWallets: [...new Set([...(row.owner_wallet ? [row.owner_wallet] : []),
      ...(Array.isArray(details.ownerWallets) ? details.ownerWallets.filter((value): value is string => typeof value === "string") : [])].map(value => value.toLowerCase()))],
    ...(row.product === "spot" ? { feesWallet: details.feesWallet, ...(row.fee_tx_hash ? { feeTxHash: row.fee_tx_hash } : {}), ...(details.spotNetworks !== undefined ? { spotNetworks: details.spotNetworks } : {}), ...(details.integrationMode === "ui" || details.integrationMode === "existing" ? { integrationMode: details.integrationMode } : {}), ...(typeof details.tradingFeeTenthsBps === "number" ? { tradingFeeTenthsBps: details.tradingFeeTenthsBps } : {}), ...(row.partner_id ? { partnerId: row.partner_id } : {}), ...(details.dexUrl ? { dexUrl: details.dexUrl } : {}) } : {
      ...(row.affiliate_id ? { affiliateId: row.affiliate_id } : {}), partnerId: reviewOnly ? details.requestedPartnerId : row.affiliate_id ? "global" : typeof details.partnerId === "string" ? details.partnerId : row.partner_id ?? "global", chainIds: details.chainIds, revenueWallet: details.revenueWallet,
      ...(typeof depositTxHash === "string" && Number.isSafeInteger(depositChainId) ? { depositTxHash, depositChainId } : {}),
      ...(typeof details.appUrl === "string" && details.appUrl ? { appUrl: details.appUrl } : {}),
      appUrlVersion: Number.isSafeInteger(details.appUrlVersion) && Number(details.appUrlVersion) >= 0 ? details.appUrlVersion : 0,
      ...(details.integrationMode === "ui" || details.integrationMode === "api" ? { integrationMode: details.integrationMode } : {}),
      ...(typeof details.builderFeeTenthsBps === "number" ? { builderFeeTenthsBps: details.builderFeeTenthsBps } : {}),
    }),
  };
}

/** Public read-only summaries can be listed by their connected wallet claim. */
export async function listWalletRequests(database: Pool, address: string) {
  const result = await database.query<WalletRequestRow>(
    `SELECT id, product, details, status, created_at, owner_wallet, partner_id, affiliate_id,
       ${spotFeeHashColumn}, NOT ${workspaceSubmitted} AS delivery_pending, dex_registration_proof->'message'->>'timestamp' AS signed_at FROM workspaces
     WHERE (lower(owner_wallet) = lower($1) OR
       (product = 'perps' AND details @> '{"reviewOnly":true}' AND details->>'claimedWallet' = lower($1)))
       AND (${workspaceSubmitted} OR notification_state IN ('sending','queued')) AND status <> 'cancelled'
     ORDER BY created_at DESC`, [address],
  );
  return result.rows.map(walletRequestSummary);
}

/** Acknowledgement records delivery independently of the review decision. */
export async function markRequestDelivered(database: Database, id: string, token: string, attempt: number): Promise<Date> {
  const result = await database.query<{ delivered_at: Date }>(
    `UPDATE workspaces SET delivered_at = COALESCE(delivered_at, now()), notification_state = 'delivered'
     WHERE id = $1 AND access_token_hash = $2 AND notification_attempts = $3 AND notification_state = 'sending'
     RETURNING delivered_at`,
    [id, tokenHash(token), attempt],
  );
  if (!result.rows[0]) throw new Error("Request delivery could not be saved.");
  return result.rows[0].delivered_at;
}

/** Public status lookup requires the caller's unguessable request token. */
export async function getRequestStatus(database: Database, id: string, token: string): Promise<string | undefined> {
  const result = await database.query<{ status: string }>(
    `SELECT ${publicWorkspaceStatus} AS status FROM workspaces WHERE id = $1 AND access_token_hash = $2 AND ${workspaceSubmitted}`,
    [id, tokenHash(token)],
  );
  return result.rows[0]?.status;
}

export async function listReviewRequests(database: Pool) {
  const result = await database.query(
    `SELECT id, product, details - 'attemptFingerprint' AS details, partner_id, owner_wallet, ${publicWorkspaceStatus} AS status, created_at, approved_at, approved_by FROM workspaces WHERE ${workspaceSubmitted} ORDER BY created_at DESC`,
  );
  return result.rows;
}

/** Approve the current delivered request only if it has not changed since review. */
export async function approveSetupRequest(database: Pool, id: string, admin: string, expectedVersion: number): Promise<boolean> {
  const result = await database.query(
    `UPDATE workspaces SET status = 'approved', approved_at = now(), approved_by = $2
     WHERE id = $1 AND status = 'pending' AND ${workspaceSubmitted}
       AND (product = 'spot' OR (${hasPerpsFundingForReview} AND dex_registration_proof IS NOT NULL))
       AND NOT (details @> '{"reviewOnly":true}') AND COALESCE(details->>'workspaceVersion', '0') = $3 RETURNING id`,
    [id, admin.toLowerCase(), String(expectedVersion)],
  );
  return !!result.rowCount;
}
