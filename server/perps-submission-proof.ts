import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { verifyTypedData, type Address, type Hex } from "viem";
import { verifyWalletMessage } from "./verify-wallet-signature.js";
import { referralTypedData, setupConfirmationMessage } from "../src/features/onboarding/affiliate-authorization.js";
import type { preparePerpsRequest } from "../src/features/onboarding/perps-request.js";
import { isRecord } from "../src/features/onboarding/terms-policy.js";
import { resolvePerpsDepositTarget } from "./perps-deposit-target.js";

type Setup = ReturnType<typeof preparePerpsRequest>;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const WINDOW_MS = 5 * 60_000;

/** Accept a fresh affiliate signature only for its first exact setup attempt. */
export async function verifyPerpsSubmissionProof(proof: unknown, setup: Setup, attempt: { requestId: string; accessToken: string }, database: Pool, resolveTarget = resolvePerpsDepositTarget): Promise<boolean> {
  if (!isRecord(proof) || (proof.kind !== "affiliate" && proof.kind !== "setup") || typeof proof.signature !== "string" || !/^0x(?:[\da-f]{2}){1,8192}$/i.test(proof.signature) ||
    !Number.isSafeInteger(proof.timestamp) || Math.abs(Date.now() - Number(proof.timestamp)) > WINDOW_MS ||
    !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(attempt.requestId) || !/^[\da-f]{64}$/i.test(attempt.accessToken)) return false;
  const timestamp = Number(proof.timestamp), signature = proof.signature as Hex, address = setup.ownerWallet as Address;
  if (proof.kind === "setup") {
    try { return await verifyWalletMessage(address, setupConfirmationMessage(setup, attempt.requestId, attempt.accessToken, timestamp), signature, setup.chainIds[0]); }
    catch { return false; }
  }
  const target = await resolveTarget(setup.chainIds[0]);
  try { if (!await verifyTypedData({ address, ...referralTypedData(setup.chainIds[0], target.rollup, address, setup.affiliateId.toUpperCase(), timestamp), signature })) return false; }
  catch { return false; }
  if (Date.now() - timestamp > WINDOW_MS) return false;
  const proofHash = digest(signature.toLowerCase());
  const scopeHash = digest(JSON.stringify({ setup, ...attempt }));
  await database.query("DELETE FROM portal_perps_affiliate_proofs WHERE expires_at < now() - interval '1 minute'");
  await database.query(
    `INSERT INTO portal_perps_affiliate_proofs (proof_hash, scope_hash, expires_at) VALUES ($1, $2, $3)
     ON CONFLICT (proof_hash) DO NOTHING`,
    [proofHash, scopeHash, new Date(timestamp + WINDOW_MS)],
  );
  const result = await database.query<{ scope_hash: string }>("SELECT scope_hash FROM portal_perps_affiliate_proofs WHERE proof_hash = $1", [proofHash]);
  return result.rows[0]?.scope_hash === scopeHash;
}
