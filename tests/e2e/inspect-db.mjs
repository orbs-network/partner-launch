import { randomBytes } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, rename, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import EmbeddedPostgres from "embedded-postgres";
import { Client } from "pg";
import { localPort } from "./server.mjs";

const here = fileURLToPath(import.meta.url);
const archive = resolve(dirname(here), "../../.local-qa");

export async function saveDatabase(db, dataDir) {
  const client = new Client({ connectionString: db.connectionString });
  const password = randomBytes(32).toString("hex");
  await client.connect();
  try {
    await client.query("CREATE ROLE portal_qa_reader LOGIN PASSWORD '" + password + "'");
    await client.query("GRANT SELECT ON workspaces, spot_deposits, perps_deposits TO portal_qa_reader");
  } finally { await client.end(); }
  // Copy only a cleanly stopped cluster, including its actual migrations and test receipts.
  await db.stop();
  await mkdir(archive, { recursive: true, mode: 0o700 });
  const run = await mkdtemp(join(archive, "run-"));
  await cp(dataDir, join(run, "postgres"), { recursive: true });
  await writeFile(join(run, "reader-password"), password, { mode: 0o600 });
  const pointer = join(archive, basename(run) + ".tmp");
  await writeFile(pointer, basename(run), { mode: 0o600 });
  await rename(pointer, join(archive, "latest"));
  console.log("Saved test database at " + run);
}

async function inspect() {
  const name = await readFile(join(archive, "latest"), "utf8");
  if (!/^run-[a-zA-Z0-9]+$/.test(name)) throw new Error("Unknown local test run.");
  const run = join(archive, name);
  const password = await readFile(join(run, "reader-password"), "utf8");
  const port = await localPort();
  const database = new EmbeddedPostgres({ databaseDir: join(run, "postgres"), port, persistent: true,
    postgresFlags: ["-c", "listen_addresses=127.0.0.1", "-c", "default_transaction_read_only=on"], onLog() {} });
  await database.start();
  const endpoint = `postgresql://portal_qa_reader:${password}@127.0.0.1:${port}/postgres`;
  const client = new Client({ connectionString: endpoint });
  try {
    await client.connect();
    const workspaces = (await client.query(`SELECT id, product, details->>'appName' AS dex, status, owner_wallet,
      coalesce(partner_id, affiliate_id) AS partner_id, delivered_at FROM workspaces ORDER BY created_at`)).rows;
    const deposits = (await client.query(`SELECT 'spot' AS product, s.request_id AS workspace_id, s.owner_wallet,
        s.chain_id, s.amount_raw::numeric / 1000000 AS usdc, s.tx_hash AS transaction_hash, s.verified_at
      FROM spot_deposits s WHERE s.verified_at IS NOT NULL
      UNION ALL
      SELECT 'perps', w.id, d.owner_wallet, d.chain_id,
        (d.transaction_details->>'amountRaw')::numeric / power(10::numeric, (d.transaction_details->>'decimals')::int),
        d.transaction_hash, d.verified_at FROM perps_deposits d
      LEFT JOIN workspaces w ON w.product = 'perps' AND w.details->>'reportedDepositTxHash' = d.transaction_hash
        AND lower(w.owner_wallet) = d.owner_wallet AND (w.details->'chainIds'->>0)::bigint = d.chain_id
      WHERE d.transaction_hash IS NOT NULL ORDER BY verified_at`)).rows;
    console.table(workspaces.map(({ dex, product, status, id }) => ({ dex, product, status, id })));
    console.table(deposits.map(({ product, usdc, transaction_hash }) => ({ product, usdc, transaction_hash })));
    await writeFile(join(run, "rows.json"), JSON.stringify({ workspaces, deposits }, null, 2) + "\n", { mode: 0o600 });
    await writeFile(join(run, "connection.txt"), endpoint + "\n", { mode: 0o600 });
    console.log("Read-only PostgreSQL listening on 127.0.0.1:" + port);
    console.log("Connection URL: " + join(run, "connection.txt"));
    console.log("Query results: " + join(run, "rows.json"));
  } finally { await client.end(); }
  await new Promise(res => { process.once("SIGINT", res); process.once("SIGTERM", res); });
  await database.stop();
}

if (process.argv[1] && resolve(process.argv[1]) === here) await inspect();
