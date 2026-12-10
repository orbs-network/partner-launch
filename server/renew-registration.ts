import { hasPerpsFundingForReview, workspaceSubmitted } from "./request-repository.js";
import type { Pool } from "pg";
import type { NextApiRequest, NextApiResponse } from "next";
import { servingOrigin } from "./request-origin.js";
import { requestDatabase } from "./request-database.js";
import { allowAttempt, NotificationRequestError } from "./setup-notification.js";
import { subpartnerNotification } from "./subpartner-notification.js";

export async function renewRegistrationHandler(req: NextApiRequest, res: NextApiResponse, database?: Pool) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).end(); }
  const origin = servingOrigin(req);
  if (!origin || req.headers.origin !== origin || (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin"))
    return res.status(403).end();
  if (req.headers["content-type"]?.split(";")[0] !== "application/json") return res.status(415).end();
  const { id, registration } = req.body ?? {};
  if (typeof id !== "string" || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id) || typeof registration !== "string")
    return res.status(400).json({ error: "Invalid setup registration." });
  if (!allowAttempt(req)) return res.status(429).json({ error: "Wait a minute before trying again." });
  try {
    const db = database ?? requestDatabase();
    const eligible = `product = 'perps' AND status <> 'cancelled' AND ${hasPerpsFundingForReview} AND dex_registration_proof IS NOT NULL AND ${workspaceSubmitted}`;
    const { rows } = await db.query(`SELECT owner_wallet, affiliate_id, details->'builderFeeTenthsBps' AS fee FROM workspaces WHERE id = $1 AND ${eligible}`, [id]);
    if (!rows[0]) return res.status(404).json({ error: "This setup has no registration to renew." });
    const { owner_wallet, affiliate_id, fee } = rows[0];
    const { proof } = await subpartnerNotification(registration, undefined, { ownerWallet: owner_wallet, affiliateId: affiliate_id, builderFeeTenthsBps: fee },
      { summaryHtml: "" });
    const updated = await db.query(`UPDATE workspaces SET dex_registration_proof = $2::jsonb
      WHERE id=$1 AND ${eligible} AND owner_wallet=$3 AND affiliate_id=$4 AND details->'builderFeeTenthsBps'=to_jsonb($5::integer)
        AND (dex_registration_proof = $2::jsonb OR (dex_registration_proof->'message'->>'timestamp')::bigint < $6)
      RETURNING id`, [id, JSON.stringify(proof), owner_wallet, affiliate_id, fee, proof.message.timestamp]);
    if (!updated.rowCount) return res.status(409).json({ error: "The registration changed. Refresh the setup." });
    return res.json({ renewed: true });
  } catch (error) {
    if (error instanceof NotificationRequestError) return res.status(error.status).json({ error: error.message });
    return res.status(503).json({ error: "Registration renewal is unavailable. Try again." });
  }
}
