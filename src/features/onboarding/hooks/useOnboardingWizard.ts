import { useQueryClient } from "@tanstack/react-query";
import { mockMode } from "@/features/onboarding/mock/mode";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAccount, useConfig } from "wagmi";
import { getAccount } from "wagmi/actions";
import { useOnboardingStore } from "../store";
import { withUrlScheme } from "@/lib/dex-url";
import { useStepHistory } from "@/hooks/useStepHistory";
import { focusStepStart } from "@/lib/step-focus";
import { clearPerpsRoute, perpsStepUrl } from "../perps-route";
import { getStepError } from "../validation";
import { getSetupCompletionError } from "../completion-validation";
import { launchProgress, launchStepOrder } from "../launch-flow";
import { rememberCompletedSetup } from "../saved-setups";
import { selectablePerpsChains } from "@/config/chains";
import { useNextStepData } from "./useNextStepData";
import { useReviewAffiliate } from "./useReviewAffiliate";
import { usePerpsFundingRequirement } from "./usePerpsFundingRequirement";
import { useConnectToContinue } from "./useConnectToContinue";
import {
  BUILD_UI_STEP,
  INTEGRATION_CHOICE_STEP,
  FUNDING_STEP,
  NETWORKS_STEP,
  REVENUE_STEP,
  TERMS_STEP,
  WELCOME_STEP,
  onboardingStepOrder as stepOrder,
  onboardingSteps as steps,
} from "../onboarding-steps";

export function useOnboardingWizard(externalBusy = false) {
  const draft = useOnboardingStore();
  const config = useConfig();
  const client = useQueryClient();
  const wallet = useAccount();
  const [actionError, setActionError] = useState<{ message: string; revision: number } | null>(null);
  const dismissActionError = () => setActionError(null);
  const showActionError = (message: string) => setActionError({ message, revision: useOnboardingStore.getState().revision });
  const [resetOpen, setResetOpen] = useState(false);
  // Keep fields neutral until the user attempts to continue.
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const connection = useConnectToContinue(showActionError);
  const [showCompletion, setShowCompletion] = useState(draft.completed);
  const actionPending = !!submitting || actionBusy || externalBusy || connection.pending;
  const funding = usePerpsFundingRequirement(actionPending);
  const nextStep = useNextStepData(showActionError);
  const busy = actionPending || nextStep.waiting;
  const affiliate = useReviewAffiliate(busy || showCompletion);
  const referralBlocked = draft.step === INTEGRATION_CHOICE_STEP && wallet.isConnected &&
    (affiliate.checkingReferral || affiliate.referralUnavailable || !!affiliate.conflictingCode);
  const baseStep = steps[draft.step] ?? steps[0];
  const activeStep = draft.step === BUILD_UI_STEP && draft.integrationMode === "api"
    ? { ...baseStep, name: "Integration prompt", title: "Your API integration prompt", intro: "Use this prompt to integrate perpetual trading into your DEX or server." }
    : baseStep;
  const activeOrder = launchStepOrder(draft.integrationMode);
  const stepError = (submitted
    ? draft.step === NETWORKS_STEP && draft.chainIds.length !== 1
      ? "Choose one network for this setup."
      : getStepError(draft.step, draft) ?? ""
    : "");
  const continueLabel =
    activeStep.id === "welcome"
      ? "Get started"
      : activeStep.id === "funding"
        ? "Submit setup"
        : activeStep.id === "integration-choice" && connection.pending ? "Connecting wallet…" : activeStep.id === "integration-choice" && !wallet.isConnected ? "Connect wallet & continue" : activeStep.id === "networks" ? "Continue" : "Next";
  const headingRef = useRef<HTMLHeadingElement>(null);
  const previousStepRef = useRef(draft.step);
  const resetButtonRef = useRef<HTMLButtonElement>(null);
  const onBusyChange = useCallback(
    (value: boolean) => setActionBusy(value),
    [],
  );
  useEffect(() => {
    if (previousStepRef.current !== draft.step) {
      const heading = headingRef.current ?? document.querySelector<HTMLElement>("main h1");
      focusStepStart(document.querySelector<HTMLElement>("#onboarding-step input:not([type='hidden']):not([type='radio']):not([type='range'])"), heading);
      window.scrollTo({ top: 0, behavior: "instant" });
    }
    previousStepRef.current = draft.step;
  }, [draft.step]);
  useEffect(() => {
    if (draft.step === WELCOME_STEP) document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true });
  }, [draft.launchPath, draft.step]);
  function stepLocked(target: number) {
    if (referralBlocked && target !== WELCOME_STEP && target !== INTEGRATION_CHOICE_STEP) return true;
    return target === FUNDING_STEP && draft.step !== FUNDING_STEP && (!affiliate.ready || funding.depositCheck.balanceFetching);
  }
  function navigate(step: number) {
    if (busy || !activeOrder.includes(step) || stepLocked(step)) return;
    const current = useOnboardingStore.getState();
    if (current.step === INTEGRATION_CHOICE_STEP && stepOrder.indexOf(step) > stepOrder.indexOf(INTEGRATION_CHOICE_STEP) && !getAccount(config).isConnected) {
      connection.connect(() => nextStep.advance(step, commitStep));
      return;
    }
    if (stepOrder.indexOf(step) > stepOrder.indexOf(NETWORKS_STEP) && current.chainIds.length !== 1) {
      current.setStep(NETWORKS_STEP);
      setSubmitted(true);
      return;
    }
    commitStep(step);
  }
  function commitStep(step: number) {
    dismissActionError();
    setSubmitted(false);
    useOnboardingStore.getState().setStep(step);
    setShowCompletion(false);
  }
  // Browser Back/Forward between steps; completion has no step to return to.
  useStepHistory("perps", showCompletion ? null : draft.step, (target) => {
    if (busy || showCompletion || !activeOrder.includes(target) || stepLocked(target)) return false;
    const current = useOnboardingStore.getState();
    const reachable = target === WELCOME_STEP
      || launchProgress(current, false).some((item) => item.target === target && !item.disabled);
    if (!reachable) return false;
    navigate(target);
    return true;
  }, perpsStepUrl);
  function selectNetwork(chainId: number) {
    const current = useOnboardingStore.getState();
    if (busy || current.step !== NETWORKS_STEP || !selectablePerpsChains.some(chain => chain.id === chainId)) return;
    current.setChainIds([chainId], { waitForContinue: true });
  }
  function choosePath(path: "creator" | null) {
    if (busy) return;
    draft.setLaunchPath(path);
    navigate(path === null ? WELCOME_STEP : INTEGRATION_CHOICE_STEP);
  }
  function finish() {
    const currentDraft = useOnboardingStore.getState();
    const invalidStep = launchStepOrder(currentDraft.integrationMode).find(step => step !== FUNDING_STEP && getStepError(step, currentDraft));
    if (invalidStep !== undefined) {
      currentDraft.setStep(invalidStep);
      setSubmitted(true);
      return;
    }
    if (mockMode) {
      useOnboardingStore.setState({ completed: true });
      client.removeQueries({ queryKey: ["perps-deposits"] });
      clearPerpsRoute();
      setShowCompletion(true);
      window.scrollTo(0, 0);
      return;
    }
    const account = getAccount(config);
    const invalid = getSetupCompletionError(currentDraft, account);
    if (invalid) throw new Error(invalid);
    try {
      rememberCompletedSetup({ ...currentDraft, completed: true });
    } catch (cause) {
      throw cause instanceof Error ? cause : new Error("We couldn’t save your pending request. Please try again.");
    }
    currentDraft.complete();
    clearPerpsRoute();
    setShowCompletion(true);
    dismissActionError();
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  function next() {
    if (busy || referralBlocked) return;
    if (draft.step === TERMS_STEP) return;
    if (draft.step === REVENUE_STEP && getAccount(config).status !== "connected") return;
    const selected = useOnboardingStore.getState();
    if (selected.step === BUILD_UI_STEP && selected.integrationMode !== "api") {
      const url = withUrlScheme(selected.appUrl ?? "");
      if (url !== (selected.appUrl ?? "")) selected.setAppUrl(url);
    }
    if (selected.step === NETWORKS_STEP && selected.chainIds.length === 1 && selectablePerpsChains.some(chain => chain.id === selected.chainIds[0])) {
      selected.setChainIds(selected.chainIds);
    }
    const currentDraft = useOnboardingStore.getState();
    const invalid = currentDraft.step === NETWORKS_STEP && currentDraft.chainIds.length !== 1
      ? "Choose one network for this setup." : getStepError(currentDraft.step, currentDraft);
    if (invalid) {
      setSubmitted(true);
      requestAnimationFrame(() => {
        const field =
          document.querySelector<HTMLElement>('main [aria-invalid="true"]') ??
          document.querySelector<HTMLElement>(
            'main form [role="checkbox"], main form input:not([type="hidden"])',
          );
        (field ?? headingRef.current)?.focus();
      });
      return;
    }
    const target = activeOrder[activeOrder.indexOf(currentDraft.step) + 1];
    if (target === undefined) return;
    if (currentDraft.step === INTEGRATION_CHOICE_STEP && !getAccount(config).isConnected) {
      connection.connect(() => nextStep.advance(target, commitStep));
      return;
    }
    dismissActionError();
    nextStep.advance(target, commitStep);
  }
  function openReset() {
    if (busy) return;
    setResetOpen(true);
  }
  function reset() {
    if (busy) return;
    useOnboardingStore.getState().reset();
    if (mockMode) client.removeQueries({ queryKey: ["perps-deposits"] });
    dismissActionError();
    setSubmitted(false);
    setShowCompletion(false);
    setResetOpen(false);
  }
  return {
    step: draft.step,
    activeStep,
    affiliate,
    progress: launchProgress(draft, busy).map(item => item.target !== undefined && stepLocked(item.target) ? { ...item, disabled: true } : item),
    depositCheck: funding.depositCheck,
    busy,
    canContinue: !busy && !referralBlocked && (draft.step !== REVENUE_STEP || wallet.status === "connected") && (draft.step !== NETWORKS_STEP || (draft.chainIds.length === 1 && selectablePerpsChains.some(chain => chain.id === draft.chainIds[0]))),
    continueLabel,
    nextPending: nextStep.waiting,
    walletRestoring: (wallet.isConnecting || wallet.isReconnecting) && !connection.pending && !actionBusy,
    stepError,
    actionError: actionError?.revision === draft.revision ? actionError.message : "",
    showCompletion,
    resetOpen,
    headingRef,
    resetButtonRef,
    onBusyChange,
    submitting,
    onSubmittingChange: setSubmitting,
    navigate,
    choosePath,
    selectNetwork,
    back: () => navigate(activeOrder[activeOrder.indexOf(draft.step) - 1] ?? WELCOME_STEP),
    next,
    onComplete: finish,
    reset,
    openReset,
    closeReset: () => setResetOpen(false),
  };
}
