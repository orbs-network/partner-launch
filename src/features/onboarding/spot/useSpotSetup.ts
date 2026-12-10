import { SETUPS_PATH } from "@/config/routes";
import { mockMode } from "@/features/onboarding/mock/mode";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useAccount } from "wagmi";
import { generateSpotAppId } from "./app-id";
import { useQuery } from "@tanstack/react-query";
import { useStepHistory } from "@/hooks/useStepHistory";
import { focusStepStart } from "@/lib/step-focus";
import { generateLocalTestPartnerId, isLocalTestPartner } from "../local-test-partner";
import { emptySpotDraft, restoreSpotStep, spotDraftPartnerId, spotStepError, spotStepsForMode } from "./spot-setup";
import { clearSpotDraft, clearSubmittedSpotAttempt, readSpotAttempt, readSpotDraft, rememberSpotAttempt, writeSpotDraft, type SpotDraftScope } from "./spot-draft-storage";
import { getAvailableSpotAppId } from "./spot-app-id-availability";
import { spotStoryDetails } from "../story-details";
import { useSpotSubmission } from "./useSpotSubmission";
import { useSpotDeploymentFee } from "./useSpotDeploymentFee";
import type { SpotEditableField } from "./spot-setup";

export function useSpotSetup(disabled: boolean, connectedAddress: string | undefined, disconnected: boolean, scope: SpotDraftScope) {
  const { address } = useAccount();
  const [draft, setDraft] = useState(() => readSpotDraft(scope));
  const [tried, setTried] = useState(false);
  const { appName, paymentId } = draft;
  const inFlight = useRef(false);
  const { saved, phase: submissionPhase, submitting, submit, dismissSaveError, resetSubmission } = useSpotSubmission(inFlight);
  const missingId = !draft.partnerId && !draft.localTestPartnerId;
  const paymentPartnerId = (draft.recoveredFeeToken ? draft.partnerId : draft.paymentPartnerId) ?? spotDraftPartnerId(draft);
  const finalStep = draft.step === "deposit";
  const fee = useSpotDeploymentFee(draft.localTestPartnerId ?? generateSpotAppId(appName), paymentPartnerId, paymentId, !saved, !!draft.recoveredFeeToken);
  const feePaid = fee.payment?.state === "paid" && !fee.statusError && !!connectedAddress;
  const assignedId = fee.payment?.assignedPartnerId;
  if (!saved && assignedId && assignedId !== draft.partnerId) {
    setDraft({ ...draft, partnerId: assignedId, paymentPartnerId,
      ...(finalStep || draft.step === "review" ? { step: "build", policyAccepted: false } as const : {}) });
  }
  const paymentStarted = !saved && !!fee.payment && fee.payment.state !== "unpaid";
  const [rejected, setRejected] = useState<{ partnerId: string; paymentId: string } | null>(null);
  const rejectedId = rejected && rejected.paymentId === paymentId && rejected.partnerId === draft.partnerId ? rejected.partnerId : undefined;
  const needsId = !saved && !!paymentId && (missingId || !!rejectedId);
  const waitingForId = needsId && (draft.step === "build" || draft.step === "review" || finalStep);
  const appId = useQuery({
    queryKey: ["spot-app-id-availability", appName, paymentId, rejectedId],
    queryFn: async ({ signal }) => {
      const candidate = isLocalTestPartner(appName) ? generateLocalTestPartnerId("spot") : mockMode ? generateSpotAppId(appName) : await getAvailableSpotAppId(appName, signal);
      if (candidate === rejectedId) throw new Error("Couldn’t find an available Spot Dex ID. Try again.");
      return candidate;
    },
    enabled: needsId, retry: 1, networkMode: "always",
  });
  if (needsId && appId.isSuccess && !appId.isFetching) {
    const partnerId = appId.data;
    setDraft({ ...draft, partnerId, ...(rejectedId ? { step: "build", policyAccepted: false } as const : {}), ...(isLocalTestPartner(appName) ? { localTestPartnerId: partnerId } : {}) });
  }
  const busy = disabled || submitting || fee.busy;
  // Keep an unfinished setup and its accepted terms bound to the same wallet shown in Review.
  const usesFeeWallet = draft.step !== "integration" && draft.step !== "app";
  const feesWallet = connectedAddress ?? (disconnected && draft.step === "wallet" ? "" : draft.feesWallet);
  if (usesFeeWallet && !saved && !busy && feesWallet.toLowerCase() !== draft.feesWallet.toLowerCase()) {
    setDraft({ ...draft, feesWallet, policyAccepted: false, step: finalStep ? "review" : draft.step });
  }
  const headingRef = useRef<HTMLHeadingElement>(null);
  const spotSteps = spotStepsForMode(draft.integrationMode);
  const index = spotSteps.findIndex((step) => step.id === draft.step);
  const step = spotSteps[index];
  const error = tried ? spotStepError(draft.step, draft) : undefined;
  useEffect(() => {
    if (saved) {
      clearSubmittedSpotAttempt(scope.wallet, draft);
      clearSpotDraft(scope.wallet);
    }
    else writeSpotDraft(draft, scope);
  }, [draft, scope, saved]);
  useEffect(() => {
    if (window.location.pathname === SETUPS_PATH) return;
    const field = draft.step === "wallet" ? "spot-fee" : `spot-${draft.step}`;
    focusStepStart(saved || draft.step === "review" ? null : document.getElementById(field), headingRef.current);
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [draft.step, saved]);
  function update(field: SpotEditableField, value: string) {
    if (busy || saved || inFlight.current || draft[field] === value) return;
    dismissSaveError();
    const renamed = field === "appName";
    if (renamed && paymentStarted) return;
    const newAttempt = renamed && draft.step === "review" ? readSpotAttempt(scope.wallet, value) ?? { paymentId: crypto.randomUUID() } : undefined;
    setDraft(current => ({ ...current, [field]: value,
      ...(renamed ? { localTestPartnerId: undefined, partnerId: undefined, paymentPartnerId: undefined, paymentId: undefined, recoveredFeeToken: undefined, ...newAttempt } : {}),
      policyAccepted: field === "contact" && current.policyAccepted }));
  }
  function selectIntegration(mode: "ui" | "existing") {
    if (busy || saved || inFlight.current) return;
    setDraft(current => ({ ...current, integrationMode: mode, policyAccepted: false }));
  }
  function navigate(target: number) {
    if (busy || saved || inFlight.current || !spotSteps[target]) return;
    const invalid = spotSteps.slice(0, target).find((item) => spotStepError(item.id, draft));
    if (target > index && (invalid || (draft.step === "wallet" && !connectedAddress))) return;
    const targetStep = spotSteps[target].id;
    const startLookup = targetStep !== "integration" && targetStep !== "app" && !draft.partnerId && !draft.localTestPartnerId && !paymentId;
    const attempt = startLookup ? readSpotAttempt(scope.wallet, appName) ?? { paymentId: crypto.randomUUID() } : undefined;
    setDraft(current => ({ ...current, step: targetStep, ...attempt }));
    setTried(false);
    dismissSaveError();
  }
  // Browser Back/Forward between Spot steps; a submitted setup has no step to return to.
  useStepHistory<string>("spot", saved ? null : draft.step, (target) => {
    const targetStep = restoreSpotStep(target);
    const position = spotSteps.findIndex((item) => item.id === targetStep);
    if (busy || saved || inFlight.current || position < 0) return false;
    if (position > index && draft.step === "wallet" && !connectedAddress) return false;
    if (position > index && spotSteps.slice(0, position).some((item) => spotStepError(item.id, draft))) return false;
    navigate(position);
    return true;
  });
  async function next() {
    if (busy || saved || inFlight.current || waitingForId) return;
    const invalid = spotSteps.slice(0, index + 1)
      .map((item) => ({ id: item.id, error: spotStepError(item.id, draft) }))
      .find((item) => item.error);
    if (invalid?.error) {
      // Render the errors before choosing a field, while this submit still owns focus.
      flushSync(() => {
        setTried(true);
        setDraft((current) => ({ ...current, step: invalid.id }));
      });
      const invalidField = headingRef.current?.closest("main")?.querySelector<HTMLElement>('[aria-invalid="true"]');
      (invalidField ?? document.getElementById(`spot-${invalid.id}`))?.focus();
      return;
    }
    if (!finalStep) {
      navigate(index + 1);
      return;
    }
    if (!feePaid || !fee.payment) return;
    if (mockMode) await submit(draft);
    else if (paymentId && fee.payment.id) {
      const { id, tag, hash, quote, manualCreditId } = fee.payment;
      const reference = hash ? { id, hash, tag, quote } : manualCreditId ? { id, manualCreditId } : undefined;
      if (!reference) return;
      const idTaken = await submit(draft, reference);
      if (idTaken) setRejected({ partnerId: spotDraftPartnerId(draft), paymentId });
    }
  }

  async function deposit() {
    if (busy || saved || inFlight.current || waitingForId || draft.step !== "deposit" ||
        !address || !paymentId || address.toLowerCase() !== connectedAddress?.toLowerCase() || draft.feesWallet.toLowerCase() !== address.toLowerCase() ||
        spotSteps.some(item => spotStepError(item.id, draft))) return;
    inFlight.current = true;
    try { await fee.deposit(spotStoryDetails(draft)); }
    finally { inFlight.current = false; }
  }

  function acceptPolicy(accepted: boolean) {
    if (busy || saved || inFlight.current) return;
    setDraft((current) => ({ ...current, policyAccepted: accepted }));
  }
  function reset() {
    if (busy || inFlight.current) return false;
    if (!saved && (paymentStarted || finalStep)) rememberSpotAttempt(scope.wallet, draft);
    // Start over can unmount Spot before its persistence effect runs.
    clearSpotDraft(scope.wallet);
    resetSubmission();
    setDraft(emptySpotDraft());
    setTried(false);
    dismissSaveError();
    const url = new URL(window.location.href);
    url.searchParams.set("setup", "spot");
    window.history.replaceState(window.history.state, "", url);
    return true;
  }
  function resetSubmittedForHome() {
    if (!saved || busy || inFlight.current) return;
    clearSpotDraft(scope.wallet);
    resetSubmission();
    setDraft(emptySpotDraft());
    setTried(false);
    dismissSaveError();
  }
  const progress = spotSteps.map((item, position) => ({
    name: item.name, target: position, active: position === index,
    done: position < index && !spotStepError(item.id, draft),
    disabled: busy || position > index,
  }));
  return { draft, saved, step, index, error, headingRef, progress, update, selectIntegration, navigate, next, acceptPolicy, reset, resetSubmittedForHome, busy, submitting, submissionPhase, waitingForId, fee, feePaid, deposit, paymentStarted,
    appIdUnavailable: appId.isError && !appId.isFetching, retryAppId: () => { void appId.refetch(); },
    back: () => {
      if (index === 0) return false;
      navigate(index - 1);
      return true;
    } };
}
