import {
  BUILD_UI_STEP, FUNDING_STEP, onboardingSteps, onboardingStepOrder, WELCOME_STEP, type StepProgress,
} from "./onboarding-steps";
import type { OnboardingDraft } from "./state/types";
import { getStepError } from "./validation";

// Both integration choices visit this step. Its content depends on the selected mode.
export const launchStepOrder: (mode?: OnboardingDraft["integrationMode"]) => readonly number[] = () => onboardingStepOrder;

export function nextLaunchStep(step: number, integrationMode?: OnboardingDraft["integrationMode"]) {
  const order = launchStepOrder(integrationMode);
  return order[order.indexOf(step) + 1] ?? FUNDING_STEP;
}

export function previousLaunchStep(step: number, integrationMode?: OnboardingDraft["integrationMode"]) {
  const order = launchStepOrder(integrationMode);
  return order[order.indexOf(step) - 1] ?? WELCOME_STEP;
}

export function launchProgress(draft: OnboardingDraft, busy: boolean): StepProgress[] {
  const order = launchStepOrder(draft.integrationMode);
  const current = order.indexOf(draft.step);
  return order.map((target, position) => ({
    target,
    name: target === BUILD_UI_STEP && draft.integrationMode === "api" ? "Integration prompt" : onboardingSteps[target].name,
    active: target === draft.step,
    done: position < current && !getStepError(target, draft),
    disabled: busy || !(position <= current || order.slice(0, position).every((step) => !getStepError(step, draft))),
  })).filter((item) => draft.launchPath === null || item.target !== WELCOME_STEP);
}
