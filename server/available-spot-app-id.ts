import type { Pool } from "pg";
import { spotAppIdCandidate } from "../src/features/onboarding/spot/app-id.js";

/** The unique Spot payment row reserves the chosen ID when payment starts. */
export async function availableSpotAppId(database: Pool, base: string): Promise<string> {
  const batchSize = 32;
  for (let start = 0; ; start += batchSize) {
    const candidates = Array.from({ length: batchSize }, (_, offset) => {
      const suffix = start + offset;
      return spotAppIdCandidate(base, suffix ? String(suffix) : "");
    });
    const result = await database.query<{ candidate: string }>(
      `SELECT candidate FROM unnest($1::text[]) WITH ORDINALITY AS ids(candidate, position)
       WHERE NOT EXISTS (SELECT 1 FROM workspaces WHERE product = 'spot' AND lower(partner_id) = lower(candidate))
         AND NOT EXISTS (SELECT 1 FROM spot_deposits WHERE partner_id = lower(candidate))
       ORDER BY position LIMIT 1`, [candidates]);
    if (result.rows[0]) return result.rows[0].candidate;
  }
}
