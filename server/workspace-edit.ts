import { deliverWorkspaceEdit, stageWorkspaceChange, WorkspaceChangePending } from "./workspace-change.js";
import { websiteCorsTask } from "./workspace-website-task.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool, PoolClient } from "pg";
import { isAddress } from "viem";
import { generateSpotAppId } from "../src/features/onboarding/spot/app-id.js";
import { validateDexUrl } from "../src/lib/dex-url.js";
import { normalizeWorkspaceEdit } from "../src/features/pending-requests/workspace-edit.js";
import { servingOrigin } from "./request-origin.js";
import { selectablePerpsChains } from "../src/config/supported-chains.js";
import { allowAttempt } from "./setup-notification.js";
import { walletRequestSummary } from "./request-repository.js";
import { requestDatabase } from "./request-database.js";
import { authenticateWallet } from "./wallet-session.js";

type Authenticate = (request: IncomingMessage, response: ServerResponse, proof: unknown) => Promise<string | undefined>;

async function readBody(request: IncomingMessage): Promise<unknown> {
  const parsed = (request as IncomingMessage & { body?: unknown }).body;
  if (parsed !== undefined) { const text = typeof parsed === "string" ? parsed : JSON.stringify(parsed); if (Buffer.byteLength(text) > 8192) throw new Error(); return JSON.parse(text); }
  const chunks: Buffer[] = []; let size = 0;
  for await (const value of request) { const chunk = Buffer.from(value); size += chunk.length; if (size > 8192) throw new Error(); chunks.push(chunk); }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

/** Verify the browser-held owner signature before saving changes and notifying the team. */
export async function workspaceEditHandler(request: IncomingMessage, response: ServerResponse, database?: Pool,
  authenticate: Authenticate = (req, _res, proof) => authenticateWallet(req, proof)): Promise<void> {
  response.setHeader("Content-Type", "application/json; charset=utf-8"); response.setHeader("Cache-Control", "private, no-store");
  const reply = (status: number, body: object) => { response.writeHead(status).end(JSON.stringify(body)); };
  if (request.method !== "POST") { response.setHeader("Allow", "POST"); reply(405, { error: "Use POST." }); return; }
  const origin = servingOrigin(request);
  if (!origin || request.headers.origin !== origin || (request.headers["sec-fetch-site"] && request.headers["sec-fetch-site"] !== "same-origin") || request.headers["content-type"]?.split(";")[0].trim() !== "application/json") { reply(403, { error: "Use the partner portal." }); return; }
  if (!allowAttempt(request)) { response.setHeader("Retry-After", "60"); reply(429, { error: "Too many attempts. Wait a minute and try again." }); return; }
  let body: unknown;
  try { body = await readBody(request); } catch { reply(400, { error: "Send a valid request." }); return; }
  if (!body || typeof body !== "object" || Array.isArray(body)) { reply(400, { error: "Check your workspace changes." }); return; }
  const value = body as Record<string, unknown>;
  if ((value.address !== undefined && (typeof value.address !== "string" || !isAddress(value.address))) || typeof value.requestId !== "string" ||
      !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(value.requestId) ||
      typeof value.version !== "number" || !Number.isSafeInteger(value.version) || value.version < 0 || value.version >= 2147483647) { reply(400, { error: "Check your workspace changes." }); return; }
  const websiteUrl = value.websiteUrl;
  if (websiteUrl !== undefined && (value.edit !== undefined || typeof websiteUrl !== "string" ||
      websiteUrl !== websiteUrl.trim() || validateDexUrl(websiteUrl, true))) {
    reply(400, { error: "Enter a valid website URL starting with https://." }); return;
  }
  let edit;
  try { edit = websiteUrl === undefined ? normalizeWorkspaceEdit(value.edit, undefined, true) : undefined; } catch (error) { reply(400, { error: error instanceof Error ? error.message : "Check your workspace changes." }); return; }
  let owner: string | undefined;
  try { owner = await authenticate(request, response, value.proof); }
  catch { reply(503, { error: "Workspace storage is unavailable. Try again." }); return; }
  if (!owner) { reply(401, { error: "Sign in with your wallet to update this workspace.", signIn: true }); return; }
  if (typeof value.address === "string" && value.address.toLowerCase() !== owner.toLowerCase()) { reply(403, { error: "Connect the wallet that owns this workspace." }); return; }
  const claim = { address: owner, requestId: value.requestId, version: value.version };
  let transaction: PoolClient | undefined;
  try {
    transaction = await (database ?? requestDatabase()).connect(); await transaction.query("BEGIN");
    const result = await transaction.query<{ details: Record<string, unknown>; product: string; partner_id: string | null; affiliate_id: string | null }>("SELECT details, product, partner_id, affiliate_id FROM workspaces WHERE id = $1 AND lower(owner_wallet) = lower($2) AND delivered_at IS NOT NULL AND status IN ('pending', 'approved') FOR UPDATE", [claim.requestId, claim.address]);
    const row = result.rows[0];
    if (!row || row.product !== (edit?.product ?? "perps") || Number(row.details.workspaceVersion ?? 0) !== claim.version) { await transaction.query("ROLLBACK"); reply(409, { error: "This workspace changed or is unavailable. Refresh and try again." }); return; }
    const partnerId = row.product === "perps" ? row.affiliate_id ?? row.partner_id : row.partner_id ?? (typeof row.details.appName === "string" ? generateSpotAppId(row.details.appName) : undefined);
    let next: Record<string, unknown>;
    let text: string;
    if (typeof websiteUrl === "string") {
      if (row.details.integrationMode === "api" || row.details.pendingEdit) {
        await transaction.query("ROLLBACK"); reply(409, { error: "Refresh and review your workspace before updating its website." }); return;
      }
      next = { ...row.details, appUrl: websiteUrl, appUrlVersion: Number(row.details.appUrlVersion ?? 0) + 1, workspaceVersion: claim.version + 1 };
      text = ["Workspace website updated", `DEX ID: ${partnerId}`, `DEX URL: ${websiteUrl}`, `Owner wallet: ${claim.address}`, `Request ID: ${claim.requestId}`].join("\n");
    } else if (edit) {
      const savedUrl = row.product === "spot" ? row.details.dexUrl : row.details.appUrl;
      // A hidden historical URL can accompany edits to other fields.
      if (edit.url !== savedUrl || (edit.product === "perps" && edit.integrationMode !== "api")) {
        const urlError = validateDexUrl(edit.url);
        if (urlError) { await transaction.query("ROLLBACK"); reply(400, { error: urlError }); return; }
      }
      if (edit.product === "perps" && !selectablePerpsChains.some(chain => chain.id === edit.chainId) && !(Array.isArray(row.details.chainIds) && row.details.chainIds.length === 1 && row.details.chainIds[0] === edit.chainId)) { await transaction.query("ROLLBACK"); reply(400, { error: "Choose a supported network." }); return; }
      if (typeof partnerId !== "string" || edit.partnerId !== partnerId) { await transaction.query("ROLLBACK"); reply(400, { error: `${row.product === "perps" ? "Affiliate" : "Partner"} ID cannot be changed.` }); return; }
      if (edit.product === "perps" && row.details.appUrl && !edit.url) {
        await transaction.query("ROLLBACK"); reply(400, { error: "Enter a replacement website URL." }); return;
      }
      const { contact } = edit;
      next = { ...row.details, appName: edit.appName, ...(row.product === "spot" || !row.affiliate_id ? { partnerId } : { affiliateId: partnerId }), integrationMode: edit.integrationMode, workspaceVersion: claim.version + 1 };
      delete next.pendingEdit;
      if (edit.product === "spot") {
        Object.assign(next, { feesWallet: edit.wallet, tradingFeeTenthsBps: edit.fee });
        if (edit.url) next.dexUrl = edit.url; else delete next.dexUrl;
      } else {
        Object.assign(next, { revenueWallet: edit.wallet, builderFeeTenthsBps: edit.fee, chainIds: [edit.chainId], appUrlVersion: Number(row.details.appUrlVersion ?? 0) + 1 });
        if (edit.url) next.appUrl = edit.url;
      }
      text = [`Workspace updated`, `Product: ${edit.product}`, `DEX name: ${edit.appName}`, `${edit.product === "spot" ? "Partner" : "Affiliate"} ID: ${edit.partnerId}`, `Integration: ${edit.integrationMode}`, ...(edit.product === "perps" && edit.integrationMode === "api" ? [] : [`DEX URL: ${edit.url || "Not provided"}`]), `${edit.product === "spot" ? "Fees" : "Revenue"} wallet: ${edit.wallet}`, `${edit.product === "spot" ? "Trading fee" : "Additional fees"}: ${(edit.fee / 1000).toFixed(3)}%`, ...(edit.chainId ? [`Network: ${edit.chainId}`] : []), `Contact: ${contact || "Unchanged"}`, `Owner wallet: ${claim.address}`, `Request ID: ${claim.requestId}`].join("\n");
    } else {
      throw new Error("Missing workspace update");
    }
    if (row.product === "perps" && next.integrationMode !== "api" && typeof next.appUrl === "string") {
      const task = websiteCorsTask(next.appUrl, row.details.integrationMode === "api" ? undefined : row.details.appUrl);
      if (task) text += `\n\n${task}`;
    }
    const change = await stageWorkspaceChange(transaction, claim.requestId, claim.version, { kind: "edit", details: next, partnerId });
    await transaction.query("COMMIT");
    transaction.release();
    transaction = undefined;
    const db = database ?? requestDatabase();
    const updated = await deliverWorkspaceEdit(db, claim.requestId, change, text);
    reply(200, { submitted: true, request: walletRequestSummary(updated) });
  } catch (error) {
    if (transaction) await transaction.query("ROLLBACK").catch(() => {});
    reply(error instanceof WorkspaceChangePending ? 409 : 503, { error: error instanceof WorkspaceChangePending ? error.message :
      "Couldn’t confirm the workspace change. Refresh the workspace and ask the team to check delivery if it remains pending." });
  }
  finally { transaction?.release(); }
}
