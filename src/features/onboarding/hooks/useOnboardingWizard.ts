import { useCallback, useEffect, useRef, useState } from "react";
import { useAccount, useConfig } from "wagmi";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useQueryClient } from "@tanstack/react-query";
import { useMountedRef } from "@/hooks/useMountedRef";
import { getAccount } from "wagmi/actions";
import { useOnboardingStore } from "../store";
import { useStepHistory } from "@/hooks/useStepHistory";
import { focusStepStart } from "@/lib/step-focus";
import { clearPerpsRoute, perpsStepUrl } from "../perps-route";
import { getStepError } from "../validation";
import { validateRevenueWallet } from "../revenue-settings";
import { getSetupCompletionError } from "../completion-validation";
import { launchProgress, launchStepOrder, needsUrlRecovery, nextLaunchStep, previousLaunchStep } from "../launch-flow";
import { rememberCompletedSetup } from "../saved-setups";
import { selectablePerpsChains } from "@/config/chains";
import { usePartnerAvailability } from "./usePartnerAvailability";
import { canUseExistingPerpsBalance } from "../perps-deposit";
import { getStorageAvailable } from "../store";
import { perpsAccountBalanceOptions, usePerpsAccountBalance } from "./usePerpsAccountBalance";
import { useConnectToContinue } from "./useConnectToContinue";
import { withUrlScheme } from "@/lib/dex-url";
import {
  APP_URL_STEP,
  BUILD_UI_STEP,
  INTEGRATION_CHOICE_STEP,
  FUNDING_STEP,
  NETWORKS_STEP,
  PARTNER_STEP,
  TERMS_STEP,
  WELCOME_STEP,
  onboardingStepOrder as stepOrder,
  onboardingSteps as steps,
} from "../onboarding-steps";

export function useOnboardingWizard(externalBusy = false) {
  const draft = useOnboardingStore();
  const config = useConfig();
  const wallet = useAccount();
  const queryClient = useQueryClient();
  const mounted = useMountedRef();
  const balance = usePerpsAccountBalance(draft.chainIds.length === 1 ? draft.chainIds[0] : undefined, draft.step !== PARTNER_STEP);
  const skipAttempt = useRef(false);
  const { openConnectModal } = useConnectModal();
  let canSkip = false;
  try { canSkip = !!wallet.isConnected && !!wallet.address && draft.chainIds.length === 1 && balance.data === true && !balance.isError && canUseExistingPerpsBalance(draft, draft.chainIds[0], wallet.address); } catch { /* Keep the deposit step when recovery storage is unavailable. */ }
  const [actionError, setActionError] = useState<{ message: string; revision: number } | null>(null);
  const dismissActionError = () => setActionError(null);
  const showActionError = (message: string) => setActionError({ message, revision: useOnboardingStore.getState().revision });
  const [resetOpen, setResetOpen] = useState(false);
  // Keep fields neutral until the user attempts to continue.
  const [submitted, setSubmitted] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const connection = useConnectToContinue(showActionError);
  const { checkingPartner, partnerCheck, partnerCheckInFlight, checkedPartnerRef, checkPartnerAndContinue, existingAffiliateId } = usePartnerAvailability(navigate);
  const [showCompletion, setShowCompletion] = useState(draft.completed);
  // Set by Review's Edit links so Next (or a network choice) returns straight to Review.
  const [returnToReview, setReturnToReview] = useState(false);
  // Field to focus after an Edit link opens a step whose first field is a different one.
  const editFocusRef = useRef<string | null>(null);
  const returning = returnToReview && draft.step !== TERMS_STEP && draft.step !== FUNDING_STEP;
  const busy = actionBusy || externalBusy || checkingPartner || connection.pending;
  const baseStep = steps[draft.step] ?? steps[0];
  const activeStep = draft.step === APP_URL_STEP && draft.integrationMode === "api" ? { ...baseStep, name: "Contact", title: "Contact details", intro: "Tell us how to reach you if needed." }
    : draft.step === PARTNER_STEP && existingAffiliateId ? { ...baseStep, title: "Your affiliate ID", intro: "We’ll use the affiliate ID associated with your wallet for this setup." }
    : draft.step === TERMS_STEP && canSkip ? { ...baseStep, intro: "Check your details and accept the terms. You’ll choose your affiliate ID next." } : draft.step === BUILD_UI_STEP && draft.integrationMode === "api"
    ? { ...baseStep, name: "API prompt", title: "Your API integration prompt", intro: "Use this prompt to integrate perpetual trading into your DEX or server." }
    : baseStep;
  const activeOrder = launchStepOrder(draft.integrationMode, needsUrlRecovery(draft)).filter(step => !(canSkip && draft.step !== FUNDING_STEP && step === FUNDING_STEP));
  const stepError = (submitted
    ? draft.step === NETWORKS_STEP && draft.chainIds.length !== 1
      ? "Choose one network for this setup."
      : getStepError(draft.step, draft) ?? ""
    : "") || (draft.step === PARTNER_STEP && partnerCheck?.id === draft.partnerName
      ? partnerCheck.kind === "taken" ? "This affiliate ID is already taken. Choose another one." : partnerCheck.kind === "existing" ? "Use the affiliate ID already associated with your wallet." : "" : "");
  const continueLabel =
    activeStep.id === "welcome"
      ? "Get started"
      : activeStep.id === "funding"
        ? "Submit setup"
        : activeStep.id === "integration-choice" && connection.pending ? "Connecting wallet…" : activeStep.id === "integration-choice" && !wallet.isConnected ? "Connect wallet & continue" : returning ? "Save changes" : activeStep.id === "networks" ? "Continue" : "Next";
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
      const editField = editFocusRef.current ? document.getElementById(editFocusRef.current) : null;
      editFocusRef.current = null;
      focusStepStart(editField ?? document.querySelector<HTMLElement>("#onboarding-step input:not([type='hidden']):not([type='radio']):not([type='range'])"), heading);
      window.scrollTo({ top: 0, behavior: "instant" });
    }
    previousStepRef.current = draft.step;
  }, [draft.step]);
  useEffect(() => {
    if (draft.step === WELCOME_STEP) document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true });
  }, [draft.launchPath, draft.step]);
  useEffect(() => {
    const ready = connection.ready;
    if (!ready || busy) return;
    connection.clearReady();
    const current = useOnboardingStore.getState();
    const account = getAccount(config);
    if (current.step === INTEGRATION_CHOICE_STEP && current.revision === ready.revision && current.integrationMode === ready.integrationMode && account.isConnected && account.address?.toLowerCase() === ready.address.toLowerCase()) navigate(ready.target);
  });
  async function continueWithBalance(from: number) {
    if (skipAttempt.current) return;
    const initial = useOnboardingStore.getState(), account = getAccount(config);
    if (!account.isConnected || !account.address || initial.chainIds.length !== 1) {
      if (from === TERMS_STEP) { if (openConnectModal) openConnectModal(); else showActionError("Wallet connection isn’t ready. Please try again."); }
      return;
    }
    const address = account.address, chainId = initial.chainIds[0], revision = initial.revision;
    try { if (!canUseExistingPerpsBalance(initial, chainId, address)) { if (from === TERMS_STEP) navigate(FUNDING_STEP); return; } }
    catch { if (from === TERMS_STEP) navigate(FUNDING_STEP); return; }
    skipAttempt.current = true; dismissActionError(); setActionBusy(true);
    try {
      const funded = await queryClient.fetchQuery({ ...perpsAccountBalanceOptions(chainId, address), staleTime: 0 });
      const current = useOnboardingStore.getState(), live = getAccount(config);
      if (!mounted.current || current.step !== from || current.revision !== revision || current.chainIds.length !== 1 || current.chainIds[0] !== chainId || !live.isConnected || live.address?.toLowerCase() !== address.toLowerCase() || live.connector?.uid !== account.connector?.uid) return;
      if (funded && canUseExistingPerpsBalance(current, chainId, address)) {
        if (!getStorageAvailable()) throw new Error("Browser storage is unavailable. Enable it and try again.");
        current.setPerpsBalanceSkip({ payer: address, chainId });
        if (!getStorageAvailable()) throw new Error("Browser storage is unavailable. Enable it and try again.");
        useOnboardingStore.getState().setStep(PARTNER_STEP);
      } else if (from === TERMS_STEP) {
        current.setPerpsBalanceSkip(undefined);
        useOnboardingStore.getState().setStep(FUNDING_STEP);
      }
    } catch {
      if (mounted.current && useOnboardingStore.getState().step === from) {
        showActionError("Couldn’t verify your existing balance. Please try again.");
      }
    } finally { skipAttempt.current = false; if (mounted.current) setActionBusy(false); }
  }
  function navigate(step: number) {
    if (busy || partnerCheckInFlight.current || !activeOrder.includes(step)) return;
    const current = useOnboardingStore.getState();
    if (current.step === INTEGRATION_CHOICE_STEP && stepOrder.indexOf(step) > stepOrder.indexOf(INTEGRATION_CHOICE_STEP) && !getAccount(config).isConnected) {
      connection.connect(step, current.revision);
      return;
    }
    if (current.step === PARTNER_STEP && stepOrder.indexOf(step) > stepOrder.indexOf(PARTNER_STEP) &&
      (checkedPartnerRef.current?.id !== current.partnerName || checkedPartnerRef.current.revision !== current.revision)) {
      void checkPartnerAndContinue(current.partnerName, current.revision, current.contact ?? "", step);
      return;
    }
    if (stepOrder.indexOf(step) > stepOrder.indexOf(NETWORKS_STEP) && current.chainIds.length !== 1) {
      current.setStep(NETWORKS_STEP);
      setSubmitted(true);
      return;
    }
    dismissActionError();
    setSubmitted(false);
    if (step === TERMS_STEP || step === WELCOME_STEP) setReturnToReview(false);
    current.setStep(step);
    setShowCompletion(false);
  }
  // Browser Back/Forward between steps; completion has no step to return to.
  useStepHistory("perps", showCompletion ? null : draft.step, (target) => {
    if (busy || showCompletion || !activeOrder.includes(target)) return false;
    const current = useOnboardingStore.getState();
    if (current.step === PARTNER_STEP && stepOrder.indexOf(target) > stepOrder.indexOf(PARTNER_STEP) &&
      (checkedPartnerRef.current?.id !== current.partnerName || checkedPartnerRef.current.revision !== current.revision)) return false;
    const reachable = target === WELCOME_STEP
      || launchProgress(current, false).some((item) => item.target === target && !item.disabled);
    if (!reachable) return false;
    navigate(target);
    return true;
  }, perpsStepUrl);
  function selectNetwork(chainId: number) {
    const current = useOnboardingStore.getState();
    if (busy || current.step !== NETWORKS_STEP || !selectablePerpsChains.some(chain => chain.id === chainId)) return;
    current.setChainIds([chainId]);
  }
  function choosePath(path: "creator" | null) {
    if (busy) return;
    draft.setLaunchPath(path);
    navigate(path === null ? WELCOME_STEP : INTEGRATION_CHOICE_STEP);
  }
  function finish() {
    const currentDraft = useOnboardingStore.getState();
    const invalidStep = launchStepOrder(currentDraft.integrationMode, needsUrlRecovery(currentDraft)).find(step => step !== FUNDING_STEP && getStepError(step, currentDraft));
    if (invalidStep !== undefined) {
      currentDraft.setStep(invalidStep);
      setSubmitted(true);
      return;
    }
    const account = getAccount(config);
    const invalid = getSetupCompletionError(currentDraft, account);
    if (invalid) {
      showActionError(invalid);
      return;
    }
    try {
      rememberCompletedSetup({ ...currentDraft, completed: true });
    } catch (cause) {
      showActionError(cause instanceof Error ? cause.message : "We couldn’t save your pending request. Please try again.");
      return;
    }
    currentDraft.complete();
    clearPerpsRoute();
    setShowCompletion(true);
    dismissActionError();
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  function normalizeAppUrl() {
    const current = useOnboardingStore.getState();
    if (current.integrationMode === "api") return;
    const url = current.appUrl ?? "";
    if (withUrlScheme(url) !== url) current.setAppUrl(withUrlScheme(url));
  }
  function next() {
    if (busy || partnerCheckInFlight.current) return;
    if (useOnboardingStore.getState().step === APP_URL_STEP) normalizeAppUrl();
    const currentDraft = useOnboardingStore.getState();
    const invalid = currentDraft.step === NETWORKS_STEP && currentDraft.chainIds.length !== 1
      ? "Choose one network for this setup." : getStepError(currentDraft.step, currentDraft);
    if (invalid) {
      setSubmitted(true);
      requestAnimationFrame(() => {
        const field =
          (activeStep.id === "revenue" && validateRevenueWallet(currentDraft.revenueWallet)
            ? document.getElementById("revenue-wallet")
            : null) ??
          document.querySelector<HTMLElement>('main [aria-invalid="true"]') ??
          document.querySelector<HTMLElement>(
            'main form [role="checkbox"], main form input:not([type="hidden"])',
          );
        (field ?? headingRef.current)?.focus();
      });
      return;
    }
    if (currentDraft.step === TERMS_STEP) {
      void continueWithBalance(TERMS_STEP);
    } else if (currentDraft.step === PARTNER_STEP) {
      void checkPartnerAndContinue(currentDraft.partnerName, currentDraft.revision, currentDraft.contact ?? "", reviewTarget() ?? nextLaunchStep(PARTNER_STEP, currentDraft.integrationMode, needsUrlRecovery(currentDraft)));
    } else {
      navigate(reviewTarget() ?? nextLaunchStep(currentDraft.step, currentDraft.integrationMode, needsUrlRecovery(currentDraft)));
    }
  }
  /** Review, when an Edit link opened this step and every detail before Review is valid. */
  function reviewTarget() {
    if (!returnToReview) return undefined;
    const current = useOnboardingStore.getState();
    const order = launchStepOrder(current.integrationMode, needsUrlRecovery(current));
    const beforeReview = order.slice(1, order.indexOf(TERMS_STEP));
    if (current.chainIds.length !== 1 || beforeReview.some((step) => getStepError(step, current))) return undefined;
    return TERMS_STEP;
  }
  function editFromReview(step: number, field?: string) {
    if (busy) return;
    editFocusRef.current = field ?? null;
    setReturnToReview(true);
    navigate(step);
  }
  function openReset() {
    if (busy) return;
    setResetOpen(true);
  }
  function reset() {
    if (busy) return;
    useOnboardingStore.getState().reset();
    dismissActionError();
    setSubmitted(false);
    setReturnToReview(false);
    setShowCompletion(false);
    setResetOpen(false);
  }
  const progress = launchProgress(draft, busy).filter(item => !((canSkip || (wallet.isConnected && balance.isFetching)) && draft.step !== FUNDING_STEP && item.target === FUNDING_STEP)).map(item => draft.step === PARTNER_STEP &&
    item.target !== undefined && stepOrder.indexOf(item.target) > stepOrder.indexOf(PARTNER_STEP)
      ? { ...item, disabled: true } : item);
  return {
    step: draft.step,
    activeStep,
    hasExistingAffiliate: !!existingAffiliateId,
    launchPath: draft.launchPath,
    integrationMode: draft.integrationMode,
    progress,
    busy,
    canContinue: !busy && (draft.step !== NETWORKS_STEP || (draft.chainIds.length === 1 && selectablePerpsChains.some(chain => chain.id === draft.chainIds[0]))),
    continueLabel,
    checkingPartner,
    connectingWallet: connection.pending,
    walletRestoring: (wallet.isConnecting || wallet.isReconnecting) && !connection.pending && !actionBusy && !checkingPartner,
    stepError,
    actionError: actionError?.revision === draft.revision ? actionError.message : "",
    partnerCheckUnavailable: draft.step === PARTNER_STEP && partnerCheck?.id === draft.partnerName && partnerCheck.kind === "unavailable",
    showCompletion,
    resetOpen,
    headingRef,
    resetButtonRef,
    onBusyChange,
    navigate,
    choosePath,
    selectNetwork,
    // While editing from Review, Back returns there once the details are valid again.
    back: () => navigate((returning ? reviewTarget() : undefined) ?? (draft.step === PARTNER_STEP && !activeOrder.includes(FUNDING_STEP) ? TERMS_STEP : previousLaunchStep(draft.step, draft.integrationMode, needsUrlRecovery(draft)))),
    next,
    onFundingConfirmed: finish,
    editFromReview,
    reset,
    openReset,
    closeReset: () => setResetOpen(false),
  };
}
