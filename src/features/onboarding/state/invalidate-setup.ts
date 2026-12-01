import { retainDepositStepConfirmations } from "../deposit-step";
import type { OnboardingState } from "./types";

/** Clear consent and proofs when signed setup details change. */
export function invalidateSetup(current: OnboardingState) {
  return {
    termsAcceptedVersion: null,
    setupSubmission: undefined,
    setupRequestReceipt: undefined,
    depositStepConfirmations: retainDepositStepConfirmations(current),
    termsSignatures: {},
    completed: false,
    revision: current.revision + 1,
  };
}
