import { telegramCode, telegramLink, telegramText } from "./telegram-html.js";
import type { Pool, PoolClient } from "pg";
import { formatUnits, type Address, type Hash } from "viem";

type Database = Pool | PoolClient;

export async function verifiedPerpsFunding(database: Database, chainId: number, payer: Address, hash?: Hash) {
  const stored = await database.query<{ transaction_hash: Hash | null }>(
    `SELECT transaction_hash FROM perps_deposits WHERE chain_id = $1 AND owner_wallet = $2
     AND ($3::text IS NULL OR transaction_hash = $3) ORDER BY (transaction_hash IS NOT NULL) DESC, verified_at DESC LIMIT 1`,
    [chainId, payer.toLowerCase(), hash?.toLowerCase() ?? null],
  );
  const verifiedHash = stored.rows[0]?.transaction_hash;
  return { hasDeposited: !!verifiedHash, hasBalance: verifiedHash === null, ...(verifiedHash ? { verifiedHash } : {}) };
}

/** Read the compact fields for the team notification without loading receipt logs. */
export async function verifiedDepositSummary(db: Database, chainId: number, payer: Address, explorer: string, hash?: Hash) {
  const { rows } = await db.query<{ hash: string; amount: string; decimals: number; recipient: string; block: string; gas: string }>(
    `SELECT transaction_hash AS hash, transaction_details->>'amountRaw' AS amount,
       (transaction_details->>'decimals')::integer AS decimals, transaction_details->>'to' AS recipient,
       transaction_details->>'blockNumber' AS block, transaction_details->>'gasUsed' AS gas
     FROM perps_deposits WHERE chain_id=$1 AND owner_wallet=$2 AND transaction_hash IS NOT NULL
       AND ($3::text IS NULL OR transaction_hash=$3) ORDER BY verified_at DESC LIMIT 1`,
    [chainId, payer.toLowerCase(), hash?.toLowerCase() ?? null]);
  const row = rows[0];
  if (!row) return;
  return ["<b>Trading deposit</b>",
    `Verified deposit: ${formatUnits(BigInt(row.amount), row.decimals)} USDC · ${telegramLink(`${explorer}/tx/${row.hash}`, "View transaction")}`,
    `From: ${telegramCode(payer)}`, `To: ${telegramCode(row.recipient)}`,
    `Block: ${telegramText(row.block)} · Gas used: ${telegramText(row.gas)}`].join("\n");
}

/** Polling can reuse a stored receipt. Submission rechecks its canonical block. */
export async function recordPerpsDeposit(database: Database, chainId: number, payer: Address, hash: Hash, recheck = false) {
  if (!recheck && (await verifiedPerpsFunding(database, chainId, payer, hash)).hasDeposited) return;
  const { verifyPerpsDepositReceipt } = await import("./perps-deposit-receipt.js");
  const details = await verifyPerpsDepositReceipt(chainId, payer, hash);
  await database.query(
    `INSERT INTO perps_deposits (chain_id, owner_wallet, transaction_hash, transaction_details)
     VALUES ($1, $2, $3, $4::jsonb) ON CONFLICT (chain_id, transaction_hash) WHERE transaction_hash IS NOT NULL DO UPDATE SET transaction_details = EXCLUDED.transaction_details`,
    [chainId, payer.toLowerCase(), hash.toLowerCase(), JSON.stringify(details)],
  );
}
