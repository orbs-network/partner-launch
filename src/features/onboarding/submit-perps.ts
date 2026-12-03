import { withTimeout } from "../../lib/abort-signal.js";
import { readDepositReceipt } from "./deposit-receipt-summary";
import { previousDepositReceipt } from "./stored-deposit-receipt";
import { AffiliateIdError } from "./perps-affiliate";
import type { Address, Hash } from "viem";
import type { OnboardingDraft } from "./state/types";
import { preparePerpsRequest } from "./perps-request";
import { isRecord, TERMS_VERSION } from "./terms-policy";

export function perpsSubmissionDetails(draft: OnboardingDraft, ownerWallet: Address) {
  return preparePerpsRequest({ appName: draft.displayName || draft.partnerName, affiliateId: draft.partnerName,
    ownerWallet, chainIds: draft.chainIds, revenueWallet: draft.revenueWallet, builderFeeTenthsBps: draft.builderFeeTenthsBps,
    appUrl: draft.integrationMode === "api" ? "" : draft.appUrl ?? "", launchPath: draft.launchPath, integrationMode: draft.integrationMode ?? undefined, contact: draft.contact ?? "", policyAccepted: draft.termsAcceptedVersion === TERMS_VERSION, policyVersion: draft.termsAcceptedVersion });
}

export async function submitPerps(
  draft: OnboardingDraft, ownerWallet: Address, depositTxHash: Hash | undefined,
  assertCurrent: () => void, attempt: { requestId: string; accessToken: string },
): Promise<{ submittedAt: string }> {
  assertCurrent();
  const details = perpsSubmissionDetails(draft, ownerWallet);
  const chainId = details.chainIds[0];
  const reuseBalance = !depositTxHash && draft.perpsBalanceSkip?.chainId === chainId &&
    draft.perpsBalanceSkip.payer.toLowerCase() === ownerWallet.toLowerCase();
  const depositReceipt = depositTxHash
    ? readDepositReceipt(draft.perpsDeposit?.receipt, { hash: depositTxHash, payer: ownerWallet, chainId })
    : reuseBalance ? previousDepositReceipt(chainId, ownerWallet) : undefined;
  let response: Response;
  try {
    response = await fetch("/api/perps-submit", {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: withTimeout(),
      body: JSON.stringify({ ...details, ...attempt, ...(depositTxHash ? { depositTxHash } : {}), ...(reuseBalance ? { reuseBalance } : {}), ...(depositReceipt ? { depositReceipt } : {}) }),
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
