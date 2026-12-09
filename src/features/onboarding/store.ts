import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { createOnboardingState } from "./state/actions";
import { sanitizeDraft, selectDraft } from "./state/hydration";
import { migratePerpsDraft, perpsDraftKey } from "./state/draft-owner";
import { moveStoredItemIfAbsent, safeStorage } from "./state/storage";
import { createActiveDraftStorage } from "./state/active-draft-storage";
import type { OnboardingDraft, OnboardingState } from "./state/types";

export type {
  Deposit,
  TermsSignature,
  ChainFunding,
  OnboardingDraft,
} from "./state/types";
export type { FundingConfirmation } from "./placeholder-funding";
export {
  initialDraft,
  emptyChainFunding,
  getChainFunding,
  getPendingDeposit,
} from "./state/draft";
export { getStorageAvailable } from "./state/storage";

function restoreDraft(persisted: unknown, base: OnboardingState): OnboardingState {
  const draft = sanitizeDraft(persisted);
  // Older drafts can supply a recovery hash. Confirm its receipt again before showing success.
  if (draft.perpsDeposit) delete draft.perpsDeposit.receipt;
  return { ...base, ...draft };
}

migratePerpsDraft();
export const useOnboardingStore = create<OnboardingState>()(
  persist<OnboardingState, [], [], OnboardingDraft>(createOnboardingState, {
    name: perpsDraftKey(),
    version: 2,
    storage: createActiveDraftStorage(createJSONStorage<OnboardingDraft>(() => safeStorage)),
    partialize: state => {
      const draft = selectDraft(state);
      delete draft.perpsDeposit;
      delete draft.perpsBalanceSkip;
      return draft;
    },
    migrate: (persisted) => sanitizeDraft(persisted),
    merge: restoreDraft,
  }),
);

/** Switch the persistence destination before the next edit. The local storage adapter hydrates synchronously. */
export function selectPerpsDraftOwner(address?: string): boolean {
  const store = useOnboardingStore;
  const previous = store.persist.getOptions().name;
  const name = perpsDraftKey(address);
  if (previous === name) return false;
  const adopted = !!address && previous === perpsDraftKey() && moveStoredItemIfAbsent(previous, name);
  store.persist.setOptions({ name, merge: (persisted, current) =>
    restoreDraft(persisted, { ...store.getInitialState(), revision: current.revision + 1 }) });
  if (adopted) return false;
  void store.persist.rehydrate();
  // Malformed storage must never leave the outgoing owner's live state in the incoming scope.
  if (!store.persist.hasHydrated()) store.getState().reset();
  return true;
}
