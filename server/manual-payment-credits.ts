import type { Pool, PoolClient } from "pg";
import { parseUnits, verifyMessage, type Hex } from "viem";
import { FUNDING_CHAIN_ID, FUNDING_TOKEN_ADDRESS, FUNDING_TOKEN_DECIMALS } from "../src/config/funding.js";
import { CREDIT_SIGNER, creditAmount, creditGrantMessage, creditSigningWindowMs, type CreditGrant } from "../src/features/admin/credit-authorization.js";
import type { DepositProduct } from "../src/features/admin/admin-deposit.js";
import { NotificationRequestError } from "./setup-notification.js";

const depositTable = (product: DepositProduct) => product === "spot" ? "spot_deposits" : "perps_deposits";

async function grantIdUsed(tx: PoolClient, nonce: string): Promise<boolean> {
  const { rows: [state] } = await tx.query<{ used: boolean; archived: boolean }>(`SELECT EXISTS (
    SELECT 1 FROM spot_deposits WHERE credit_grant_id = $1
    UNION ALL SELECT 1 FROM perps_deposits WHERE credit_grant_id = $1
  ) AS used, to_regclass('legacy_grants_without_deposits') IS NOT NULL AS archived`, [nonce]);
  if (state.used || !state.archived) return state.used;
  const legacy = await tx.query("SELECT 1 FROM legacy_grants_without_deposits WHERE id = $1", [nonce]);
  return !!legacy.rowCount;
}

export async function grantPaymentCredits(db: Pool, grant: Omit<CreditGrant, "nonce" | "issuedAt">, proof: Record<string, unknown>) {
  const { nonce, issuedAt, signature } = proof;
  const now = Date.now();
  if (typeof nonce !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(nonce)
      || typeof issuedAt !== "number" || !Number.isSafeInteger(issuedAt) || issuedAt > now + 30_000 || issuedAt <= now - creditSigningWindowMs
      || typeof signature !== "string" || !/^0x[0-9a-f]{130}$/i.test(signature)) {
    throw new NotificationRequestError(403, "Sign this grant with the authorized wallet and try again.");
  }
  const message = creditGrantMessage({ ...grant, nonce, issuedAt });
  const verified = await verifyMessage({ address: CREDIT_SIGNER, message, signature: signature as Hex }).catch(() => false);
  if (!verified) throw new NotificationRequestError(403, "The authorized wallet must sign this exact credit grant.");

  const { product, addresses } = grant;
  const amount = creditAmount(product);
  const spot = product === "spot";
  const tx = await db.connect();
  try {
    await tx.query("BEGIN");
    // The ID is single-use across both products, including concurrent submissions.
    await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", ["payment-credit:" + nonce]);
    if (await grantIdUsed(tx, nonce)) throw new NotificationRequestError(409, "This signed grant was already processed. Refresh deposits to see its credits.");

    const values = [nonce, amount, grant.email, CREDIT_SIGNER.toLowerCase(), message, signature, addresses, FUNDING_CHAIN_ID];
    const result = await tx.query(`INSERT INTO ${depositTable(product)}
      (id, credit_grant_id, credit_amount_usdc, credit_granted_at, credit_granted_by,
       credit_signer, credit_signed_message, credit_signature, owner_wallet, chain_id,
       ${spot ? "token_address, amount_raw" : "verified_at"})
      SELECT gen_random_uuid(), $1, $2, now(), $3, $4, $5, $6, wallet, $8, ${spot ? "$9, $10" : "NULL"}
      FROM unnest($7::text[]) AS wallet ORDER BY wallet
      ON CONFLICT (owner_wallet, chain_id) WHERE credit_grant_id IS NOT NULL DO NOTHING`,
      spot ? [...values, FUNDING_TOKEN_ADDRESS.toLowerCase(), parseUnits(amount, FUNDING_TOKEN_DECIMALS).toString()] : values);
    const added = result.rowCount ?? 0;
    if (!added) throw new NotificationRequestError(409, "All selected wallets already have a credit for this product.");
    await tx.query("COMMIT");
    return { added, existing: addresses.length - added };
  } catch (error) {
    await tx.query("ROLLBACK");
    throw error;
  } finally {
    tx.release();
  }
}

export async function walletPaymentCredit(db: Pool, product: DepositProduct, owner: string, chainId: number) {
  const { rows } = await db.query<{ id: string; requestId: string | null }>(
    `SELECT id, request_id AS "requestId" FROM ${depositTable(product)} WHERE credit_grant_id IS NOT NULL AND owner_wallet=$1 AND chain_id=$2`,
    [owner.toLowerCase(), chainId]);
  return rows[0];
}

/** Claim in the same transaction as the signed workspace and its notification reservation. */
export async function claimPaymentCredit(tx: PoolClient, product: DepositProduct, owner: string, chainId: number, creditId: string, requestId: string) {
  const claimed = await tx.query(`UPDATE ${depositTable(product)} SET request_id=$1
    WHERE credit_grant_id IS NOT NULL AND id=$2 AND owner_wallet=$3 AND chain_id=$4 AND (request_id IS NULL OR request_id=$1)`,
    [requestId, creditId, owner.toLowerCase(), chainId]);
  if (!claimed.rowCount) throw new NotificationRequestError(409, "This payment credit is unavailable. Refresh your setup to check its status.");
}
