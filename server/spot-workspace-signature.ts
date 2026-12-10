import type { PoolClient } from "pg";
import { claimDirectSpotFee } from "./direct-spot-fee.js";
import { generateSpotAppId } from "../src/features/onboarding/spot/app-id.js";
import { isAddress, isHash, isHex, type Hash } from "viem";
import { COLLECT_SPOT_FEE, FUNDING_CHAIN_ID } from "../src/config/funding.js";
import { spotWorkspaceMessage } from "../src/features/onboarding/spot/spot-workspace-signature.js";
import { isRecord } from "../src/features/onboarding/terms-policy.js";
import type { NewSetupRequest } from "./request-repository.js";
import { NotificationRequestError } from "./setup-notification.js";
import type { FeeRow } from "./spot-deposit-attempt.js";
import type { verifyFee } from "./spot-fee-chain.js";
import { claimSpotFee, PaymentRequired } from "./spot-fee-claim.js";
import { verifyWalletMessage } from "./verify-wallet-signature.js";

export async function verifySpotWorkspaceCreation(record: NewSetupRequest, db: PoolClient, body: unknown,
  origin: string, alreadyDelivered: boolean, verify?: typeof verifyFee) {
  const proof = isRecord(body) && isRecord(body.proof) ? body.proof : undefined;
  if (!proof || typeof proof.issuedAt !== "string" || !isHex(proof.signature)) {
    throw new NotificationRequestError(403, "Sign with the wallet that paid the Spot deployment fee.");
  }
  const issued = Date.parse(proof.issuedAt);
  const age = Date.now() - issued;
  if (!Number.isFinite(issued) || new Date(issued).toISOString() !== proof.issuedAt || age < -30_000 || age > 5 * 60_000) {
    throw new NotificationRequestError(403, "The workspace signature expired. Select Create workspace to sign again.");
  }
  const { appName, feesWallet, integrationMode, tradingFeeTenthsBps, dexUrl } = record.details;
  if (!record.partnerId || !record.ownerWallet || typeof appName !== "string" || typeof feesWallet !== "string" ||
      (integrationMode !== "ui" && integrationMode !== "existing") || typeof tradingFeeTenthsBps !== "number" ||
      (dexUrl !== undefined && typeof dexUrl !== "string")) {
    throw new NotificationRequestError(400, "Review your Spot workspace details and try again.");
  }
  let fee: Pick<FeeRow, "owner_wallet" | "tx_hash"> | undefined;
  const directHash = isRecord(body) && typeof body.paymentHash === "string" && isHash(body.paymentHash) ? body.paymentHash.toLowerCase() as Hash : undefined;
  if (alreadyDelivered) {
    // An acknowledged retry uses the original claim without collecting or sending again.
    const result = await db.query<Pick<FeeRow, "owner_wallet" | "tx_hash">>(
      `SELECT owner_wallet, tx_hash FROM spot_deposits WHERE request_id=$1
       AND owner_wallet=$2 AND partner_id=$3 AND verified_at IS NOT NULL`,
      [record.id, record.ownerWallet.toLowerCase(), record.partnerId.toLowerCase()]);
    fee = result.rows[0];
  } else if (directHash) {
    fee = { owner_wallet: record.ownerWallet.toLowerCase(), tx_hash: directHash };
  } else {
    if (!COLLECT_SPOT_FEE) throw new NotificationRequestError(503, "Spot payment collection is unavailable. Please try again later.");
    try { fee = await claimSpotFee(db, record, verify); }
    catch (error) {
      if (error instanceof PaymentRequired) throw new NotificationRequestError(409, error.message);
      throw error;
    }
  }
  if (!fee?.tx_hash || !isAddress(fee.owner_wallet)) {
    throw new NotificationRequestError(409, "Verify the Spot deployment fee for this Dex ID before submitting.");
  }
  const message = spotWorkspaceMessage({ appName, feesWallet, integrationMode, tradingFeeTenthsBps, dexUrl, ownerWallets: record.ownerWallets ?? [] },
    { payer: fee.owner_wallet, partnerId: record.partnerId, requestId: record.id, hash: fee.tx_hash, origin, issuedAt: proof.issuedAt });
  if (!await verifyWalletMessage(fee.owner_wallet, message, proof.signature, FUNDING_CHAIN_ID)) {
    throw new NotificationRequestError(403, "Sign the workspace details with the wallet that paid the Spot deployment fee.");
  }
  if (directHash && directHash !== fee.tx_hash) throw new NotificationRequestError(409, "The payment for this workspace changed.");
  if (directHash && !alreadyDelivered && isRecord(body)) {
    if (!COLLECT_SPOT_FEE) throw new NotificationRequestError(503, "Spot payment collection is unavailable. Please try again later.");
    const base = typeof body.localTestPartnerId === "string" ? body.localTestPartnerId : generateSpotAppId(appName);
    const tag = typeof body.paymentTag === "string" && isHash(body.paymentTag) ? body.paymentTag : null;
    try { await claimDirectSpotFee(db, record.id, fee.owner_wallet, base, record.partnerId, directHash, tag, body.paymentQuote, verify); }
    catch (error) {
      if (error instanceof PaymentRequired) throw new NotificationRequestError(409, error.message);
      throw error;
    }
  }
  return fee.tx_hash;
}
