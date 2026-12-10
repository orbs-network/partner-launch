import { withReferralDebug } from "../perps-referral-policy";
import { portalFetch } from "../../../lib/telemetry/portal-fetch.js";
import type { SpotFeeQuote } from "./spot-fee-quote";
import type { Hash } from "viem";
import type { SpotWorkspaceProof } from "./spot-workspace-signature";
import { isLocalTestPartner } from "../local-test-partner";
import { parseSpotFeePercent } from "./spot-fee";
import { normalizeContact } from "@/lib/contact";
import { isRecord } from "../terms-policy";
import { spotDraftPartnerId, type SpotDraft, type SpotSetupSnapshot } from "./spot-setup";

export class SpotIdUnavailable extends Error {}

export async function submitSpot(draft: SpotDraft, ownerWallet: string, attempt: { requestId: string; manualCreditId?: string; paymentHash?: Hash; paymentTag?: Hash | null; paymentQuote?: SpotFeeQuote }, proof: SpotWorkspaceProof): Promise<SpotSetupSnapshot> {
  const partnerId = spotDraftPartnerId(draft);
  let response: Response;
  let result: unknown;
  try {
    response = await portalFetch(withReferralDebug("/api/spot-submit"), {
      method: "POST", signal: AbortSignal.timeout(30_000), headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ partnerId, integrationMode: draft.integrationMode, appName: draft.appName, contact: draft.contact, dexUrl: draft.dexUrl, feesWallet: draft.feesWallet, tradingFeePercent: draft.tradingFeePercent,
        ...(isLocalTestPartner(draft.appName) && draft.localTestPartnerId ? { localTestPartnerId: draft.localTestPartnerId } : {}), policyAccepted: draft.policyAccepted, policyVersion: draft.policyVersion, ownerWallet, ...attempt, proof }),
    });
    result = await response.json();
  } catch {
    throw new Error("Submission could not be confirmed. Your payment is saved. Check My setups or retry this submission.");
  }
  if (!response.ok) {
    const message = isRecord(result) && typeof result.error === "string" ? result.error : "We couldn’t submit your Spot setup. Please try again.";
    if (isRecord(result) && result.code === "spot_app_id_taken") throw new SpotIdUnavailable("This Spot Dex ID was just assigned. Review the updated integration details. Your payment is saved.");
    throw new Error(message);
  }
  if (!isRecord(result) || (result.delivered !== true && !(result.created === true && result.delivered === false)) || typeof result.submittedAt !== "string" ||
    !Number.isFinite(Date.parse(result.submittedAt))) throw new Error("We couldn’t confirm your submission. Please try again.");
  return { kind: "spot", partnerId, ...(draft.integrationMode ? { integrationMode: draft.integrationMode } : {}), appName: draft.appName.trim(), feesWallet: draft.feesWallet.trim(), tradingFeeTenthsBps: parseSpotFeePercent(draft.tradingFeePercent)!, ownerWallets: [],
    ...(draft.contact.trim() ? { contact: normalizeContact(draft.contact) } : {}),
    ...(draft.dexUrl.trim() ? { dexUrl: draft.dexUrl.trim() } : {}),
    policy: { version: draft.policyVersion, acceptedAt: result.submittedAt }, transport: result.delivered ? "telegram" : "server", ...(result.delivered || result.notificationSkipped === true ? {} : { deliveryPending: true }) };
}
