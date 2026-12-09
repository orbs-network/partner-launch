import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { retryQueuedPerpsNotification } from "../server/retry-perps-notification";
import { WorkspaceNotificationRejected } from "../server/workspace-update-message";
import { newDb } from "pg-mem";

const memory = newDb();
memory.public.none(`CREATE TABLE workspaces (id uuid PRIMARY KEY, product text, details jsonb, status text,
  approved_at timestamptz, approved_by text, created_at timestamptz, owner_wallet text, partner_id text,
  affiliate_id text, dex_registration_proof jsonb, delivered_at timestamptz, notification_state text,
  notification_started_at timestamptz, notification_attempts int)`);
const { Pool } = memory.adapters.createPg();
const pool = new Pool();
const client = await pool.connect();
try {
  const perps = randomUUID();
  await client.query(`INSERT INTO workspaces(id,product,status,dex_registration_proof,notification_state,notification_attempts)
    VALUES($1,'perps','pending','{}','queued',1)`, [perps]);
  await assert.rejects(() => retryQueuedPerpsNotification(pool, perps, 1, async () => { throw new WorkspaceNotificationRejected(); }));
  let deliveries = 0;
  const send = async () => { deliveries++; };
  assert.equal(await retryQueuedPerpsNotification(pool, perps, 1, send), false);
  assert.equal(await retryQueuedPerpsNotification(pool, perps, 2, send), true);
  assert.equal(await retryQueuedPerpsNotification(pool, perps, 2, send), false);
  assert.equal(deliveries, 1);
} finally { client.release(); await pool.end(); }
