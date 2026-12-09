import { moveStoredItemIfAbsent, safeStorage } from "./storage";

const legacyKey = "perpetual-hub-onboarding";
export const perpsDraftKey = (address?: string) => `${legacyKey}:${address?.toLowerCase() ?? "anonymous"}`;

/** A recorded owner keeps the pre-scoping draft. Genuinely anonymous drafts follow the first connection. */
export function migratePerpsDraft() {
  const raw = safeStorage.getItem(legacyKey);
  if (!raw) return;
  let owner = safeStorage.getItem("partner-portal-perps-draft-wallet");
  if (!owner) {
    try {
      const { state } = JSON.parse(raw);
      owner = state?.setupRequestReceipt?.ownerWallet ?? state?.setupSubmission?.address ?? state?.perpsDeposit?.payer;
    } catch { return; }
  }
  if (owner && (typeof owner !== "string" || !/^0x[\da-f]{40}$/i.test(owner))) return;
  moveStoredItemIfAbsent(legacyKey, perpsDraftKey(owner || undefined));
}
