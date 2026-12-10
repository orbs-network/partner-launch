import { workspaceSubmitted } from "../../../server/request-repository.js";
import type { NextApiRequest, NextApiResponse } from "next";
import { requestDatabase } from "../../../server/request-database";
import { servingOrigin } from "../../../server/request-origin";
import { allowAttempt } from "../../../server/setup-notification";
import { authenticateWallet } from "../../../server/wallet-session";

export const config = { api: { bodyParser: { sizeLimit: "8kb" } } };

export default async function workspaceRecovery(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).end(); }
  const origin = servingOrigin(req);
  if (!origin || req.headers.origin !== origin) return res.status(403).end();
  if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json") return res.status(415).end();
  if (!allowAttempt(req, "workspace-recovery", 20)) { res.setHeader("Retry-After", "60"); return res.status(429).end(); }
  try {
    const owner = await authenticateWallet(req, req.body?.proof);
    if (!owner || typeof req.body?.address !== "string" || owner.toLowerCase() !== req.body.address.toLowerCase())
      return res.status(401).json({ error: "Sign with the wallet that owns this setup." });
    const db = requestDatabase();
    if (req.body.requestId !== undefined) {
      if (typeof req.body.requestId !== "string" || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(req.body.requestId))
        return res.status(400).json({ error: "Check your setup link." });
      const result = await db.query(`SELECT (details->'pendingEdit') - 'contact' AS edit, COALESCE(details->>'workspaceVersion','0') AS version
        FROM workspaces WHERE lower(owner_wallet)=$1 AND id=$2 AND ${workspaceSubmitted} AND status <> 'cancelled'`, [owner.toLowerCase(), req.body.requestId]);
      if (!result.rows.length) return res.status(404).json({ error: "Setup unavailable." });
      return res.json(result.rows[0]);
    }
    return res.status(400).json({ error: "Choose a setup." });
  } catch { return res.status(503).json({ error: "Couldn’t check saved setups. Try again." }); }
}
