import { randomBytes } from "node:crypto";
import { Client } from "pg";

export async function createRecordingDatabase(connectionString) {
  if (!connectionString) throw new Error("Set PORTAL_DATABASE_URL for an explicit --record-in-db run.");
  const endpoint = new URL(connectionString);
  if (!["postgres:", "postgresql:"].includes(endpoint.protocol)) throw new Error("Expected a PostgreSQL URL.");
  if (endpoint.hostname.endsWith(".neon.tech")) endpoint.hostname = endpoint.hostname.replace("-pooler.", ".");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname)) endpoint.searchParams.set("sslmode", "verify-full");
  if (endpoint.searchParams.has("options")) throw new Error("Use a direct database URL without PostgreSQL startup options.");

  const date = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  const schema = "portal_qa_" + date + "_" + randomBytes(4).toString("hex");
  endpoint.searchParams.set("options", "-c search_path=" + schema);
  const client = new Client({ connectionString: endpoint.href, connectionTimeoutMillis: 10_000 });
  try {
    await client.connect();
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout = '3s'");
    await client.query("CREATE SCHEMA " + schema);
    const path = await client.query("SELECT current_schemas(false)::text[] AS path");
    if (JSON.stringify(path.rows[0].path) !== JSON.stringify([schema])) {
      throw new Error("Database did not isolate the test search path.");
    }
    await client.query(`COMMENT ON SCHEMA ${schema} IS 'Browser E2E fixtures. Disposable wallets, local Anvil receipts, simulated delivery, 0 USDC.'`);
    const tables = ["workspaces", "spot_deposits", "perps_deposits"];
    // LIKE can copy references to a shared sequence or a custom default function.
    const defaults = await client.query(`SELECT column_default AS value FROM information_schema.columns
      WHERE table_schema='public' AND table_name=ANY($1) AND column_default IS NOT NULL`, [tables]);
    const expected = new Set(["now()", "gen_random_uuid()", "0", "'spot'::text", "'pending'::text"]);
    if (defaults.rows.some(row => !expected.has(row.value))) throw new Error("Review the new table defaults before recording fixtures.");
    for (const table of tables) {
      await client.query(`CREATE TABLE ${schema}.${table} (LIKE public.${table} INCLUDING ALL)`);
    }
    // LIKE omits foreign keys. The receipt must reference a workspace in this run.
    await client.query(`ALTER TABLE ${schema}.spot_deposits
      ADD FOREIGN KEY (request_id) REFERENCES ${schema}.workspaces(id),
      DROP CONSTRAINT portal_partner_payments_amount_raw_check,
      ADD CHECK (amount_raw = 0)`);
    await client.query(`CREATE VIEW ${schema}.workspace_deposits AS
      SELECT w.id AS workspace_id, w.details->>'appName' AS app_name, w.product, w.status, w.owner_wallet,
        coalesce(s.tx_hash,p.transaction_hash) AS local_tx_hash,
        coalesce(s.amount_raw::numeric / 1000000, (p.transaction_details->>'amountRaw')::numeric
          / power(10::numeric, (p.transaction_details->>'decimals')::integer)) AS usdc,
        coalesce(s.verified_at,p.verified_at) AS verified_at
      FROM workspaces w
      LEFT JOIN spot_deposits s ON w.product='spot' AND s.request_id=w.id
      LEFT JOIN perps_deposits p ON w.product='perps' AND p.transaction_hash=w.details->>'reportedDepositTxHash'
        AND p.owner_wallet=lower(w.owner_wallet) AND p.chain_id=(w.details->'chainIds'->>0)::bigint`);
    await client.query("COMMIT");
    console.log("Recording browser-created rows in PostgreSQL schema " + schema);
    return endpoint.href;
  } finally {
    await client.end();
  }
}
