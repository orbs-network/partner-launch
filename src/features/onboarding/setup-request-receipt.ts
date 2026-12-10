import { isPaymentCreditId } from "./payment-credit";
import type { OnboardingDraft } from "./state/types";
import { isSetupSubmission, setupHash } from "./setup-submission";
import { subpartnerIdPattern } from "./subpartner-registration";
import { TERMS_VERSION } from "./terms-policy";
import { isAddress, isHash, type Hash, zeroAddress, type Address } from "viem";

export interface SetupRequestReceipt {
  requestId: string;
  partnerId: string;
  status: "created" | "pending-review";
  receivedAt: string;
  mock: boolean;
  transport?: "local" | "telegram" | "server";
  notification?: "telegram";
  notificationSkipped?: true;
  verification?: "unsigned" | "signed-registration";
  verifiedDepositHash?: Hash;
  manualCreditId?: string;
  reviewOnly?: true;
  ownerWallet?: Address;
  affiliateId?: string;
  subpartnerRegistration?: true;
}

/** Acknowledgement bound to the signed setup; local functions mark their transport. */
export interface SavedSetupRequestReceipt extends SetupRequestReceipt {
  setupHash: string;
}

export function isSetupRequestReceipt(value: unknown, partnerId: string): value is SetupRequestReceipt {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const receipt = value as Record<string, unknown>;
  const walletReceipt = receipt.verification === "unsigned" || receipt.verification === "signed-registration";
  const stored = receipt.transport === "server" && receipt.verification === "signed-registration" && receipt.mock === false && receipt.notification === undefined;
  if (typeof receipt.requestId !== "string" || !receipt.requestId.trim() || receipt.requestId.length > 200 ||
    receipt.partnerId !== partnerId || (receipt.status !== "pending-review" && receipt.status !== "created") ||
    (!stored && (receipt.transport === "telegram" ? receipt.mock !== false || receipt.notification !== "telegram" : receipt.mock !== true)) ||
    (receipt.transport !== undefined && receipt.transport !== "local" && receipt.transport !== "telegram" && !stored) ||
    (receipt.notificationSkipped !== undefined && (!stored || receipt.notificationSkipped !== true)) ||
    (receipt.notification !== undefined && receipt.notification !== "telegram") ||
    (receipt.reviewOnly !== undefined && (receipt.reviewOnly !== true || receipt.verification !== "unsigned" ||
      receipt.status !== "pending-review" || receipt.transport !== "telegram" || receipt.affiliateId !== undefined || receipt.subpartnerRegistration !== undefined)) ||
    (receipt.verification !== undefined && !walletReceipt) ||
    (receipt.verification === "signed-registration" && (receipt.status !== "created" || receipt.affiliateId !== partnerId ||
      (!isPaymentCreditId(receipt.manualCreditId) && (typeof receipt.verifiedDepositHash !== "string" || !isHash(receipt.verifiedDepositHash))))) ||
    (receipt.manualCreditId !== undefined && (!isPaymentCreditId(receipt.manualCreditId) || receipt.verification !== "signed-registration" || receipt.verifiedDepositHash !== undefined)) ||
    (receipt.verifiedDepositHash !== undefined && receipt.verification !== "signed-registration") ||
    (walletReceipt && ((!stored && receipt.notification !== "telegram") || typeof receipt.ownerWallet !== "string" || !isAddress(receipt.ownerWallet) || receipt.ownerWallet.toLowerCase() === zeroAddress)) ||
    (!walletReceipt && receipt.ownerWallet !== undefined) ||
    (receipt.affiliateId !== undefined && (!walletReceipt || receipt.affiliateId !== partnerId)) ||
    (receipt.subpartnerRegistration !== undefined && (receipt.subpartnerRegistration !== true ||
      typeof receipt.affiliateId !== "string" || !subpartnerIdPattern.test(receipt.affiliateId))) ||
    typeof receipt.receivedAt !== "string") return false;
  const time = Date.parse(receipt.receivedAt);
  return Number.isFinite(time) && new Date(time).toISOString() === receipt.receivedAt;
}

export function isSavedSetupRequestReceipt(value: unknown, draft: OnboardingDraft): value is SavedSetupRequestReceipt {
  return isSetupRequestReceipt(value, draft.partnerName) && "setupHash" in value &&
    value.setupHash === setupHash(draft) && draft.termsAcceptedVersion === TERMS_VERSION &&
    (value.verification !== undefined || isSetupSubmission(draft.setupSubmission, draft));
}

export function hasSetupRequestReceipt(draft: OnboardingDraft): boolean {
  return isSavedSetupRequestReceipt(draft.setupRequestReceipt, draft);
}
