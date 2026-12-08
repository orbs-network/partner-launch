import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { createOnboardingState } from "./state/actions";
import { sanitizeDraft, selectDraft } from "./state/hydration";
import { safeStorage } from "./state/storage";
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

export const useOnboardingStore = create<OnboardingState>()(
  persist<OnboardingState, [], [], OnboardingDraft>(createOnboardingState, {
    name: "perpetual-hub-onboarding",
    version: 2,
    storage: createActiveDraftStorage(createJSONStorage<OnboardingDraft>(() => safeStorage)),
    partialize: state => {
      const draft = selectDraft(state);
      delete draft.perpsDeposit;
      delete draft.perpsBalanceSkip;
      return draft;
    },
    migrate: (persisted) => sanitizeDraft(persisted),
    merge: (persisted, current) => {
      const draft = sanitizeDraft(persisted);
      // Older drafts can supply a recovery hash. Confirm its receipt again before showing success.
      if (draft.perpsDeposit) delete draft.perpsDeposit.receipt;
      return { ...current, ...draft };
    },
  }),
);
