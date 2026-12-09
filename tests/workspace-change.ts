import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { retryQueuedPerpsNotification } from "../server/retry-perps-notification";
import { WorkspaceNotificationRejected } from "../server/workspace-update-message";
import { newDb } from "pg-mem";
import { resolveWorkspaceChange, stageWorkspaceChange, WorkspaceChangePending } from "../server/workspace-change";

const memory = newDb();
memory.public.none(`CREATE TABLE workspaces (id uuid PRIMARY KEY, product text, details jsonb, status text,
  approved_at timestamptz, approved_by text, created_at timestamptz, owner_wallet text, partner_id text,
  affiliate_id text, dex_registration_proof jsonb, delivered_at timestamptz, notification_state text,
  notification_started_at timestamptz, notification_attempts int)`);
memory.public.none((await readFile("migrations/038_workspace_pending_change.sql", "utf8")).replace("SET LOCAL lock_timeout = '5s';", ""));
const { Pool } = memory.adapters.createPg();
const pool = new Pool();
const client = await pool.connect();
try {
  const workspace = randomUUID();
  await client.query("INSERT INTO workspaces(id,product,details,status) VALUES($1,'spot','{}','pending')", [workspace]);
  const details = { workspaceVersion: 1, appName: "Example" };
  const edit = await stageWorkspaceChange(client, workspace, 0, { kind: "edit", details, partnerId: "example" });
  await assert.rejects(() => stageWorkspaceChange(client, workspace, 0, { kind: "cancel" }), WorkspaceChangePending);
  assert.deepEqual((await client.query("SELECT details FROM workspaces")).rows[0].details, {});
  const updated = await resolveWorkspaceChange(client, workspace, edit, true);
  assert.deepEqual(updated?.details, details);
  assert.equal(updated?.partner_id, "example");
  const cancel = await stageWorkspaceChange(client, workspace, 1, { kind: "cancel" });
  assert.equal(await resolveWorkspaceChange(client, workspace, edit, true), undefined);
  assert.equal((await resolveWorkspaceChange(client, workspace, cancel, false))?.status, "pending");
  const retry = await stageWorkspaceChange(client, workspace, 1, { kind: "cancel" });
  assert.equal((await resolveWorkspaceChange(client, workspace, retry, true))?.status, "cancelled");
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
