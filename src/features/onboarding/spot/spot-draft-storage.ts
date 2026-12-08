import { safeStorage } from "../state/storage";
import { isRecord } from "../terms-policy";
import { emptySpotDraft, restoreSpotDraft, SPOT_DRAFT_KEY } from "./spot-setup";

export interface SpotDraftScope { wallet?: string; fresh: boolean }

function storedDraft(): unknown {
  const saved = safeStorage.getItem(SPOT_DRAFT_KEY);
  try { return typeof saved === "string" ? JSON.parse(saved) : null; }
  catch { return null; }
}

export function storedSpotDraftWallet(saved = storedDraft()): string | undefined {
  if (!isRecord(saved)) return undefined;
  // Older drafts kept their owner separately or only recorded the fees wallet.
  const owner = "draftWallet" in saved ? saved.draftWallet : safeStorage.getItem("partner-portal-spot-draft-wallet") ?? saved.feesWallet;
  return typeof owner === "string" && owner ? owner.toLowerCase() : undefined;
}

export function readSpotDraft({ wallet, fresh }: SpotDraftScope) {
  if (fresh) return emptySpotDraft();
  const saved = storedDraft();
  const owner = storedSpotDraftWallet(saved);
  if (wallet && owner && wallet !== owner) return emptySpotDraft();
  const draft = restoreSpotDraft(saved);
  if (!draft.paymentId && (draft.partnerId || draft.localTestPartnerId)) draft.paymentId = crypto.randomUUID();
  return draft;
}
