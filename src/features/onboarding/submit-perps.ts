import { AffiliateIdError } from "./perps-affiliate";
import type { Address, Hash } from "viem";
import type { OnboardingDraft } from "./state/types";
import { preparePerpsRequest } from "./perps-request";
import type { Hex } from "viem";
import { isRecord, TERMS_VERSION } from "./terms-policy";
import { setupConfirmationMessage, type PerpsSubmissionProof } from "./affiliate-authorization";

export async function submitPerps(draft: OnboardingDraft, ownerWallet: Address, depositTxHash: Hash | undefined, assertCurrent: () => void, attempt: { requestId: string; accessToken: string }, signMessage: (args: { account: Address; message: string }) => Promise<Hex>, affiliateProof?: PerpsSubmissionProof, onReady?: () => void, onProof?: (proof: PerpsSubmissionProof) => void): Promise<{ submittedAt: string }> {
  assertCurrent();
  const details = preparePerpsRequest({ appName: draft.displayName || draft.partnerName, affiliateId: draft.partnerName,
    ownerWallet, chainIds: draft.chainIds, revenueWallet: draft.revenueWallet, builderFeeTenthsBps: draft.builderFeeTenthsBps,
    appUrl: draft.integrationMode === "api" ? "" : draft.appUrl ?? "", launchPath: draft.launchPath, integrationMode: draft.integrationMode ?? undefined, contact: draft.contact ?? "", policyAccepted: draft.termsAcceptedVersion === TERMS_VERSION, policyVersion: draft.termsAcceptedVersion });
  let response: Response;
  let submissionProof = affiliateProof;
  if (!submissionProof || Math.abs(Date.now() - submissionProof.timestamp) > 4 * 60_000) {
    const timestamp = Date.now();
    const signature = await signMessage({ account: ownerWallet, message: setupConfirmationMessage(details, attempt.requestId, attempt.accessToken, timestamp) });
    assertCurrent();
    submissionProof = { kind: "setup", timestamp, signature };
    onProof?.(submissionProof);
  }
  onReady?.();
  try {
    response = await fetch("/api/perps-submit", {
      method: "POST", headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(35_000), body: JSON.stringify({ ...details, ...attempt, submissionProof, ...(depositTxHash ? { depositTxHash } : { reuseBalance: true }) }),
    });
  } catch {
    throw new Error("We couldn’t confirm delivery to the team. Check your connection and try again. A retry may send another message.");
  }
  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = isRecord(result) && typeof result.error === "string" ? result.error : "We couldn’t submit your Perps setup. Please try again.";
    if (isRecord(result) && result.code === "affiliate_id_taken") throw new AffiliateIdError(message);
    throw new Error(message);
  }
  if (!isRecord(result) || result.delivered !== true || typeof result.submittedAt !== "string" ||
    !Number.isFinite(Date.parse(result.submittedAt))) throw new Error("We couldn’t confirm delivery to the team. Please try again.");
  return { submittedAt: result.submittedAt };
}
