import { portalFetch } from "../../lib/telemetry/portal-fetch.js";
import { AffiliateIdError } from "./perps-affiliate";
import type { Address, Hash } from "viem";
import type { OnboardingDraft } from "./state/types";
import { preparePerpsRequest } from "./perps-request";
import { withReferralDebug } from "./perps-referral-policy";
import { isRecord, TERMS_VERSION } from "./terms-policy";
import { userErrorMessage } from "@/lib/error-message";

export function perpsSubmissionDetails(draft: OnboardingDraft, ownerWallet: Address) {
  return preparePerpsRequest({ appName: draft.displayName || draft.partnerName, affiliateId: draft.partnerName,
    ownerWallet, chainIds: draft.chainIds, revenueWallet: draft.revenueWallet, builderFeeTenthsBps: draft.builderFeeTenthsBps,
    appUrl: draft.integrationMode === "api" ? "" : draft.appUrl ?? "", launchPath: draft.launchPath, integrationMode: draft.integrationMode ?? undefined, contact: draft.contact ?? "", policyAccepted: draft.termsAcceptedVersion === TERMS_VERSION, policyVersion: draft.termsAcceptedVersion });
}

export async function submitPerps(
  draft: OnboardingDraft, ownerWallet: Address, depositTxHash: Hash | undefined,
  assertCurrent: () => void, attempt: { requestId: string; accessToken: string }, registration?: string, manualCreditId?: string,
): Promise<{ submittedAt: string; delivered: boolean; notificationSkipped: boolean }> {
  assertCurrent();
  const details = perpsSubmissionDetails(draft, ownerWallet);
  let response: Response;
  try {
    response = await portalFetch(withReferralDebug("/api/perps-submit"), {
      method: "POST", signal: AbortSignal.timeout(30_000), headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...details, ...attempt, registration, manualCreditId, ...(depositTxHash ? { depositTxHash } : {}) }),
    });
  } catch (cause) {
    throw new Error(userErrorMessage(cause, "Couldn’t confirm submission. Check your connection and try again."));
  }
  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = isRecord(result) && typeof result.error === "string" ? result.error : `Setup submission failed (HTTP ${response.status}).`;
    if (isRecord(result) && result.code === "affiliate_id_taken") throw new AffiliateIdError(message);
    throw new Error(message);
  }
  if (!isRecord(result) || (result.delivered !== true && !(result.created === true && result.delivered === false)) || typeof result.submittedAt !== "string" ||
    !Number.isFinite(Date.parse(result.submittedAt))) throw new Error("We couldn’t confirm your submission. Please try again.");
  return { submittedAt: result.submittedAt, delivered: result.delivered === true, notificationSkipped: result.notificationSkipped === true && result.delivered === false };
}
