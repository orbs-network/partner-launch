import type { Pool, PoolClient } from "pg";
import type { Address, Hash } from "viem";
import { verifyPerpsDepositReceipt } from "./perps-deposit-receipt.js";

type Database = Pool | PoolClient;

export async function verifiedPerpsFunding(database: Database, chainId: number, payer: Address, hash?: Hash) {
  const stored = await database.query(
    `SELECT 1 FROM portal_perps_verified_deposits WHERE chain_id = $1 AND owner_wallet = $2
     AND ($3::text IS NULL OR transaction_hash = $3) LIMIT 1`,
    [chainId, payer.toLowerCase(), hash?.toLowerCase() ?? null],
  );
  return { hasDeposited: stored.rows.length > 0 };
}

/** Only registration of a new receipt needs the chain. Status and submission are database reads. */
export async function recordPerpsDeposit(database: Database, chainId: number, payer: Address, hash: Hash) {
  if ((await verifiedPerpsFunding(database, chainId, payer, hash)).hasDeposited) return;
  const details = await verifyPerpsDepositReceipt(chainId, payer, hash);
  await database.query(
    `INSERT INTO portal_perps_verified_deposits (chain_id, owner_wallet, transaction_hash, transaction_details)
     VALUES ($1, $2, $3, $4::jsonb) ON CONFLICT DO NOTHING`,
    [chainId, payer.toLowerCase(), hash.toLowerCase(), JSON.stringify(details)],
  );
}
