import {
  APP_URL_STEP, BUILD_UI_STEP, FUNDING_STEP, onboardingSteps, onboardingStepOrder, WELCOME_STEP, type StepProgress,
} from "./onboarding-steps";
import type { OnboardingDraft } from "./state/types";
import { getStepError } from "./validation";

export function launchStepOrder(integrationMode?: OnboardingDraft["integrationMode"], recoverUrl = false) {
  void integrationMode; void recoverUrl;
  return onboardingStepOrder;
}

/** API integrations keep this stable step for contact information. */
export function needsUrlRecovery(draft: OnboardingDraft): boolean {
  void draft;
  return false;
}

export function nextLaunchStep(step: number, integrationMode?: OnboardingDraft["integrationMode"], recoverUrl = false) {
  const order = launchStepOrder(integrationMode, recoverUrl);
  return order[order.indexOf(step) + 1] ?? FUNDING_STEP;
}

export function previousLaunchStep(step: number, integrationMode?: OnboardingDraft["integrationMode"], recoverUrl = false) {
  const order = launchStepOrder(integrationMode, recoverUrl);
  return order[order.indexOf(step) - 1] ?? WELCOME_STEP;
}

export function launchProgress(draft: OnboardingDraft, busy: boolean): StepProgress[] {
  const order = launchStepOrder(draft.integrationMode, needsUrlRecovery(draft));
  const current = order.indexOf(draft.step);
  return order.map((target, position) => ({
    target,
    name: draft.integrationMode === "api" && target === APP_URL_STEP ? "Contact" : target === BUILD_UI_STEP && draft.integrationMode === "api" ? "API prompt" : onboardingSteps[target].name,
    active: target === draft.step,
    done: position < current && !getStepError(target, draft),
    disabled: busy || !(position <= current || order.slice(0, position).every((step) => !getStepError(step, draft))),
  })).filter((item) => draft.launchPath === null || item.target !== WELCOME_STEP);
}
