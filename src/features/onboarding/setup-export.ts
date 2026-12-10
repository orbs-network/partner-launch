import { FUNDING_CHAIN_ID } from "../../config/funding";
import { getFundingConfirmations, getFundingTotal } from "./funding-history";
import type { OnboardingDraft } from "./state/types";
import { hasSetupRequestReceipt } from "./setup-request-receipt";
import { sanitizeDepositStepConfirmations } from "./deposit-step";

/** Keep the version-two download separate from server activation and real payments. */
export function createSetupExport(
  draft: OnboardingDraft,
  exportedAt = new Date().toISOString(),
) {
  const depositStepConfirmations = sanitizeDepositStepConfirmations(draft.depositStepConfirmations);
  const localRequest = hasSetupRequestReceipt(draft) && draft.setupRequestReceipt?.transport === "local";
  const unsignedRequest = hasSetupRequestReceipt(draft) && draft.setupRequestReceipt?.verification === "unsigned";
  const verified = hasSetupRequestReceipt(draft) && draft.setupRequestReceipt?.verification === "signed-registration" ? draft.setupRequestReceipt : undefined;
  const credit = verified?.manualCreditId;
  const receipt = verified && draft.perpsDeposit?.hash === verified.verifiedDepositHash ? draft.perpsDeposit?.receipt : undefined;
  return {
    version: 2 as const,
    exportedAt,
    launchPath: draft.launchPath,
    displayName: draft.displayName,
    ...(draft.integrationMode !== "api" && draft.appUrl ? { appUrl: draft.appUrl } : {}),
    platformName: draft.displayName || draft.partnerName,
    ...(draft.setupRequestReceipt?.affiliateId ? { affiliateId: draft.setupRequestReceipt.affiliateId.toUpperCase() } : { partnerId: draft.partnerName }),
    branding: { brandColor: draft.brandColor, logoDataUrl: draft.logoDataUrl },
    revenueWallet: draft.revenueWallet,
    ...(draft.builderFeeTenthsBps === undefined ? {
      requestedFeeCapBps: draft.feeCapBps, requestedCreatorShareBps: draft.requestedCreatorShareBps,
      feeModel: "share-of-trading-fees-request" as const,
    } : { builderFeeTenthsBps: draft.builderFeeTenthsBps, feeModel: "per-order-builder-fee" as const }),
    chainIds: draft.chainIds,
    fundingChainId: verified || draft.setupSubmission ? (draft.chainIds.length === 1 ? draft.chainIds[0] : null) : FUNDING_CHAIN_ID,
    fundingMode: credit ? "manual-credit" as const : verified ? "verified-deposit" as const : draft.setupRequestReceipt?.reviewOnly ? "not-collected" as const : draft.setupSubmission ? "not-started" as const : "signature-placeholder" as const,
    fundingConfirmation: draft.fundingConfirmation,
    fundingConfirmations: getFundingConfirmations(draft),
    demoFundingTotal: getFundingTotal(draft),
    fundingByChain: draft.fundingByChain,
    origins: draft.origins,
    integrationAcknowledged: draft.integrationAcknowledged,
    termsAcceptedVersion: draft.termsAcceptedVersion,
    termsSignatures: draft.termsSignatures,
    setupSubmission: draft.setupSubmission,
    setupRequestReceipt: draft.setupRequestReceipt,
    ...(depositStepConfirmations ? { depositStepConfirmations } : {}),
    submissionStatus: hasSetupRequestReceipt(draft) && draft.setupRequestReceipt?.notification === "telegram" ? "sent-to-telegram" as const : verified?.transport === "server" ? "saved-on-server" as const : localRequest ? "local-mock" as const : hasSetupRequestReceipt(draft) ? "sent-to-mock-api" as const : "saved-locally" as const,
    paymentStatus: credit ? "manual-credit" as const : verified ? "verified" as const : "not-collected" as const,
    tradingDeposit: credit ? { mode: "manual-credit" as const, chainId: draft.chainIds[0] } : verified ? { token: "USDC", chainId: draft.chainIds[0], mode: "verified-deposit" as const,
      transactionHash: verified.verifiedDepositHash, ...(receipt ? { amount: receipt.amountUsdc } : {}) } : { amount: "100", ...(draft.setupRequestReceipt?.reviewOnly ? { token: "USDC" } : unsignedRequest ? {} : { token: draft.setupSubmission?.collateral?.symbol ?? "USDC" }), chainId: draft.chainIds.length === 1 ? draft.chainIds[0] : null, mode: unsignedRequest || !draft.setupSubmission ? "not-collected" as const : "mock-signature" as const },
    provisioningStatus: "pending-team-activation" as const,
  };
}
