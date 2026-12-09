import { safeStorage, getStorageAvailable } from "../state/storage";
import { isRecord } from "../terms-policy";
import { restoreSpotDraft, SPOT_DRAFT_KEY, type SpotDraft } from "./spot-setup";

export interface SpotDraftScope { wallet?: string; fresh: boolean }

const scopedKey = (wallet?: string) => `${SPOT_DRAFT_KEY}:${wallet?.toLowerCase() || "anonymous"}`;
const attemptKey = (wallet: string, name: string) => `partner-portal-spot-attempt:${wallet.toLowerCase()}:${name.normalize("NFC").toLowerCase()}`;
function stored(key: string): unknown {
  const raw = safeStorage.getItem(key);
  try { return typeof raw === "string" ? JSON.parse(raw) : null; }
  catch { return null; }
}
function legacyOwner(saved: unknown) {
  if (!isRecord(saved)) return undefined;
  const owner = "draftWallet" in saved ? saved.draftWallet : safeStorage.getItem("partner-portal-spot-draft-wallet") ?? saved.feesWallet;
  return typeof owner === "string" && owner ? owner.toLowerCase() : undefined;
}

/** Keep only the private deposit reference when Start over clears the form. */
export function rememberSpotAttempt(wallet: string | undefined, draft: SpotDraft) {
  if (!wallet || !draft.paymentId || !(draft.partnerId || draft.localTestPartnerId)) return;
  const { paymentId, partnerId, paymentPartnerId, recoveredFeeToken, localTestPartnerId } = draft;
  safeStorage.setItem(attemptKey(wallet, draft.appName), JSON.stringify({ paymentId, partnerId, paymentPartnerId, recoveredFeeToken, localTestPartnerId }));
}

export function readSpotAttempt(wallet: string | undefined, appName: string) {
  if (!wallet || !appName) return;
  const saved = stored(attemptKey(wallet, appName));
  if (!isRecord(saved)) return;
  const { paymentId, partnerId, paymentPartnerId, recoveredFeeToken, localTestPartnerId } = restoreSpotDraft({ ...saved, appName });
  if (paymentId && (partnerId || localTestPartnerId)) return { paymentId, partnerId, paymentPartnerId, recoveredFeeToken, localTestPartnerId };
}

export function clearSubmittedSpotAttempt(wallet: string | undefined, draft: SpotDraft) {
  if (wallet && draft.paymentId && readSpotAttempt(wallet, draft.appName)?.paymentId === draft.paymentId)
    safeStorage.removeItem(attemptKey(wallet, draft.appName));
}

export function readSpotDraft({ wallet, fresh }: SpotDraftScope) {
  const legacy = stored(SPOT_DRAFT_KEY);
  const owner = legacyOwner(legacy);
  const scoped = stored(scopedKey(wallet));
  const saved = scoped ?? (owner === wallet ? legacy : null)
    ?? (wallet && !fresh ? stored(scopedKey()) ?? (!owner ? legacy : null) : null);
  const draft = restoreSpotDraft(saved);
  if (!scoped && wallet && owner !== wallet && !fresh) Object.assign(draft, readSpotAttempt(wallet, draft.appName));
  if (!draft.paymentId && (draft.partnerId || draft.localTestPartnerId)) draft.paymentId = crypto.randomUUID();
  return draft;
}

export function writeSpotDraft(draft: SpotDraft, scope: SpotDraftScope) {
  const key = scopedKey(scope.wallet);
  const legacy = stored(SPOT_DRAFT_KEY);
  const adopted = scope.wallet && !scope.fresh && !stored(key) && legacyOwner(legacy) !== scope.wallet;
  safeStorage.setItem(key, JSON.stringify(draft));
  if (!getStorageAvailable()) return;
  if (adopted) safeStorage.removeItem(scopedKey());
  if (legacy && (legacyOwner(legacy) === scope.wallet || (adopted && !legacyOwner(legacy)))) safeStorage.removeItem(SPOT_DRAFT_KEY);
}

export function clearSpotDraft(wallet?: string) {
  const owner = wallet?.toLowerCase();
  safeStorage.removeItem(scopedKey(owner));
  if (legacyOwner(stored(SPOT_DRAFT_KEY)) === owner) safeStorage.removeItem(SPOT_DRAFT_KEY);
}
