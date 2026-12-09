import { SPOT_DEPLOYMENT_FEE_AMOUNT } from "../../../config/funding.js";
import { generateSpotAppId, isSpotAppIdCandidate } from "./app-id.js";
import { isLocalTestPartner } from "../local-test-partner.js";
import { parseSpotFeePercent, validateSpotFeePercent } from "./spot-fee.js";
import { isAddress, zeroAddress } from "viem";
import { validateDexName } from "../dex-identity.js";
import { dexNameStepCopy } from "../dex-name-copy.js";
import { isRecord, TERMS_VERSION } from "../terms-policy.js";
import { MAX_DEX_URL_LENGTH, validateDexUrl } from "../../../lib/dex-url.js";
import { MAX_CONTACT_LENGTH, normalizeContact, validateContact } from "../../../lib/contact.js";
import { normalizeOwnerWallets, restoreOwnerWallets } from "../owner-wallets.js";

export const SPOT_DRAFT_KEY = "partner-portal-spot-draft-v1";
export const spotSteps = [
  { id: "integration", name: "Integration", title: "How would you like to add spot trading?", intro: "Choose a ready-made trading interface or add Spot to your existing DEX." },
  { id: "app", ...dexNameStepCopy },
  { id: "wallet", name: "Platform fee", title: "Set your platform fee", intro: "Your share of trading fees will be sent to your connected wallet." },
  { id: "build", name: "Build your DEX", title: "Build your DEX", intro: "" },
  { id: "review", name: "Review", title: "Review your Spot workspace", intro: "Check your details and accept the policy before continuing." },
  { id: "deposit", name: "Deployment fee", title: "One-time deployment fee", intro: `Your workspace includes a one-time deployment fee of ${SPOT_DEPLOYMENT_FEE_AMOUNT} USDC.` },
] as const;
export type SpotStep = (typeof spotSteps)[number]["id"];

/** Existing integrations get API instructions at the same build step. */
export function spotStepsForMode(mode: SpotDraft["integrationMode"]) {
  return mode === "existing" ? spotSteps.map(step => step.id === "build"
    ? { ...step, name: "Integration prompt", title: "Your Spot integration prompt", intro: "Paste this prompt into your coding agent to add Spot trading to your DEX." } : step) : spotSteps;
}
export type SpotEditableField = "appName" | "contact" | "tradingFeePercent";

export interface SpotDraft {
  step: SpotStep;
  integrationMode: "ui" | "existing" | null;
  appName: string;
  localTestPartnerId?: string;
  /** Keeps this draft’s payment reservation distinct from other setups with the same name. */
  paymentId?: string;
  /** Original ID bound into the transfer tag when another deposit claimed the name first. */
  paymentPartnerId?: string;
  /** Private receipt for a fee restored from an earlier draft. */
  recoveredFeeToken?: string;
  partnerId?: string;
  /** Optional email or Telegram username for the team; never stored in Pending requests. */
  contact: string;
  dexUrl: string;
  feesWallet: string;
  tradingFeePercent: string;
  ownerWallets: string[];
  policyAccepted: boolean;
  policyVersion: string;
}
export function spotDraftPartnerId(draft: SpotDraft): string {
  return draft.partnerId ?? (isLocalTestPartner(draft.appName) ? draft.localTestPartnerId : undefined) ?? generateSpotAppId(draft.appName);
}

export interface SpotSetupSnapshot {
  kind: "spot";
  partnerId?: string;
  integrationMode?: "ui" | "existing";
  appName: string;
  contact?: string;
  dexUrl?: string;
  feesWallet: string;
  tradingFeeTenthsBps: number;
  ownerWallets: string[];
  policy: { version: string; acceptedAt: string };
  transport: "telegram";
}
export function emptySpotDraft(): SpotDraft {
  return { step: "integration", integrationMode: null, appName: "", contact: "", dexUrl: "", feesWallet: "", tradingFeePercent: "0", ownerWallets: [], policyAccepted: false, policyVersion: TERMS_VERSION };
}
export function spotStepError(step: SpotStep, draft: SpotDraft): string | undefined {
  if (step === "integration" && draft.integrationMode === null) return "Choose how you want to add Spot.";
  if (step === "app") return validateDexName(draft.appName) ?? validateContact(draft.contact);
  if (step === "wallet" && (!isAddress(draft.feesWallet.trim()) || draft.feesWallet.trim().toLowerCase() === zeroAddress)) return "Connect your wallet to receive Spot fees.";
  if (step === "wallet") return validateSpotFeePercent(draft.tradingFeePercent);
  if (step === "review" && (!draft.policyAccepted || draft.policyVersion !== TERMS_VERSION)) return "Accept the terms and privacy policy before submitting your Spot setup.";
}
export function restoreSpotDraft(value: unknown): SpotDraft {
  if (!isRecord(value)) return emptySpotDraft();
  const localTestPartnerId = typeof value.localTestPartnerId === "string" && /^test[a-f0-9]{16}$/.test(value.localTestPartnerId) ? value.localTestPartnerId : undefined;
  const appName = typeof value.appName === "string" ? value.appName.slice(0, 80) : "";
  const baseId = isLocalTestPartner(appName) && localTestPartnerId ? localTestPartnerId : generateSpotAppId(appName);
  const draft: SpotDraft = {
    step: value.step === "url" ? "review" : spotSteps.find((step) => step.id === value.step)?.id ?? "app",
    integrationMode: value.integrationMode === "ui" || value.integrationMode === "existing" ? value.integrationMode : value.step === "integration" ? null : "existing",
    appName,
    ...(isSpotAppIdCandidate(baseId, value.partnerId) ? { partnerId: value.partnerId } : {}),
    ...(isSpotAppIdCandidate(baseId, value.paymentPartnerId) ? { paymentPartnerId: value.paymentPartnerId } : {}),
    ...(typeof value.recoveredFeeToken === "string" && /^[a-f0-9]{64}$/.test(value.recoveredFeeToken) ? { recoveredFeeToken: value.recoveredFeeToken } : {}),
    ...(typeof value.paymentId === "string" && /^[\da-f-]{36}$/i.test(value.paymentId) ? { paymentId: value.paymentId } : {}),
    ...(localTestPartnerId ? { localTestPartnerId } : {}),
    contact: typeof value.contact === "string" ? value.contact.slice(0, MAX_CONTACT_LENGTH + 1) : "",
    dexUrl: typeof value.dexUrl === "string" ? value.dexUrl.slice(0, MAX_DEX_URL_LENGTH + 1) : "",
    feesWallet: typeof value.feesWallet === "string" ? value.feesWallet.slice(0, 100) : "",
    tradingFeePercent: typeof value.tradingFeePercent === "string" ? value.tradingFeePercent.slice(0, 20) : "0",
    ownerWallets: restoreOwnerWallets(value.ownerWallets),
    policyAccepted: value.policyAccepted === true && value.policyVersion === TERMS_VERSION,
    policyVersion: TERMS_VERSION,
  };
  if (validateDexUrl(draft.dexUrl)) {
    draft.dexUrl = "";
    draft.policyAccepted = false;
  }
  const steps = spotStepsForMode(draft.integrationMode);
  const index = steps.findIndex((step) => step.id === draft.step);
  const invalid = steps.slice(0, index).find((step) => spotStepError(step.id, draft));
  if (invalid) { draft.step = invalid.id; draft.policyAccepted = false; }
  // Older drafts past the name step used the base ID for their prompt and payment.
  if (!draft.paymentId && !draft.partnerId && !draft.localTestPartnerId && draft.step !== "app" && draft.step !== "integration") {
    draft.partnerId = generateSpotAppId(draft.appName);
  }
  return draft;
}
/** Validated details alone do not prove delivery, wallet ownership or activation. */
export function prepareSpotSetup(draft: SpotDraft): Omit<SpotSetupSnapshot, "transport"> {
  const urlError = validateDexUrl(draft.dexUrl);
  if (urlError) throw new Error(urlError);
  for (const step of spotStepsForMode(draft.integrationMode)) {
    const error = spotStepError(step.id, draft);
    if (error) throw new Error(error);
  }
  return {
    kind: "spot", ...(draft.integrationMode ? { integrationMode: draft.integrationMode } : {}), appName: draft.appName.trim(), feesWallet: draft.feesWallet.trim(), tradingFeeTenthsBps: parseSpotFeePercent(draft.tradingFeePercent)!, ownerWallets: normalizeOwnerWallets(draft.ownerWallets),
    ...(draft.contact.trim() ? { contact: normalizeContact(draft.contact) } : {}),
    ...(draft.dexUrl.trim() ? { dexUrl: draft.dexUrl.trim() } : {}),
    policy: { version: TERMS_VERSION, acceptedAt: new Date().toISOString() },
  };
}
