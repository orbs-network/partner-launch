import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useMountedRef } from "@/hooks/useMountedRef";
import { useStepHistory } from "@/hooks/useStepHistory";
import { focusStepStart } from "@/lib/step-focus";
import { validateDexUrl } from "@/lib/dex-url";
import { generateLocalTestPartnerId, isLocalTestPartner } from "../local-test-partner";
import { safeStorage } from "../state/storage";
import { emptySpotDraft, restoreSpotDraft, SPOT_DRAFT_KEY, spotStepError, spotStepsForMode } from "./spot-setup";
import { spotAppIdExists } from "./spot-app-id-availability";
import { useSpotSubmission } from "./useSpotSubmission";
import { useSpotDeploymentFee } from "./useSpotDeploymentFee";
import { generateSpotAppId } from "./app-id";
import type { SpotDraft, SpotStep } from "./spot-setup";

function readDraft(): SpotDraft {
  try {
    const saved = safeStorage.getItem(SPOT_DRAFT_KEY);
    return restoreSpotDraft(typeof saved === "string" ? JSON.parse(saved) : null);
  } catch { return emptySpotDraft(); }
}

export function useSpotSetup(disabled: boolean) {
  const [draft, setDraft] = useState(readDraft);
  const [tried, setTried] = useState(false);
  const [walletBusy, setWalletBusy] = useState(false);
  const appId = useQuery({
    queryKey: ["spot-app-id-availability", draft.appName],
    queryFn: ({ signal }) => spotAppIdExists(draft.appName, signal),
    enabled: false,
    retry: 1,
    networkMode: "always",
  });
  const checkingAppId = appId.isFetching;
  const [appIdCheck, setAppIdCheck] = useState<{ name: string; kind: "taken" | "unavailable" } | null>(null);
  // Set by Review's Edit links so Next returns straight to Review instead of walking every step.
  const [returnToReview, setReturnToReview] = useState(false);
  const [paymentError, setPaymentError] = useState("");
  // Field to focus after an Edit link opens a step whose first field is a different one.
  const editFocus = useRef<string | null>(null);
  const inFlight = useRef(false);
  const mounted = useMountedRef();
  const { saved, submitting, submit, dismissSaveError, resetSubmission } = useSpotSubmission(inFlight, setDraft, setTried, setReturnToReview, setAppIdCheck);
  const fee = useSpotDeploymentFee(draft.localTestPartnerId ?? generateSpotAppId(draft.appName));
  const busy = disabled || walletBusy || submitting || checkingAppId || fee.busy;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const spotSteps = spotStepsForMode(draft.integrationMode, draft.integrationMode === "existing" && (draft.step === "url" || !!validateDexUrl(draft.dexUrl)));
  const index = spotSteps.findIndex((step) => step.id === draft.step);
  const step = spotSteps[index];
  const error = tried ? spotStepError(draft.step, draft) ?? (draft.step === "app" && appIdCheck?.name === draft.appName && appIdCheck.kind === "taken"
    ? "A DEX with this name already exists. Choose another DEX name." : undefined) : undefined;
  useEffect(() => {
    if (saved) safeStorage.removeItem(SPOT_DRAFT_KEY);
    else safeStorage.setItem(SPOT_DRAFT_KEY, JSON.stringify(draft));
  }, [draft, saved]);
  useEffect(() => {
    if (window.location.pathname === "/workspaces") return;
    const field = editFocus.current ?? `spot-${draft.step}`;
    editFocus.current = null;
    focusStepStart(saved || draft.step === "review" ? null : document.getElementById(field), headingRef.current);
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [draft.step, saved]);
  function update(field: "appName" | "contact" | "dexUrl" | "feesWallet" | "tradingFeePercent", value: string) {
    if (busy || saved || inFlight.current) return;
    dismissSaveError();
    // Contact only reaches the team's message, so editing it keeps the policy acceptance.
    setDraft((current) => ({ ...current, [field]: value, ...(field === "appName" && value !== current.appName ? { localTestPartnerId: undefined } : {}), policyAccepted: field === "contact" ? current.policyAccepted : false }));
  }
  function selectIntegration(mode: "ui" | "existing") {
    if (busy || saved || inFlight.current) return;
    setDraft(current => ({ ...current, integrationMode: mode, policyAccepted: false }));
  }
  function navigate(target: number) {
    if (busy || saved || inFlight.current || !spotSteps[target]) return;
    const invalid = spotSteps.slice(0, target).find((item) => spotStepError(item.id, draft));
    if (target > index && invalid) return;
    setDraft((current) => ({ ...current, step: spotSteps[target].id }));
    if (spotSteps[target].id === "review") setReturnToReview(false);
    setTried(false);
    dismissSaveError();
  }
  // Browser Back/Forward between Spot steps; a submitted setup has no step to return to.
  useStepHistory("spot", saved ? null : draft.step, (target) => {
    const position = spotSteps.findIndex((item) => item.id === target);
    if (busy || saved || inFlight.current || position < 0) return false;
    if (position > index && spotSteps.slice(0, position).some((item) => spotStepError(item.id, draft))) return false;
    navigate(position);
    return true;
  });
  async function next() {
    if (busy || saved || inFlight.current) return;
    const invalid = spotSteps.slice(0, index + 1)
      .map((item) => ({ id: item.id, error: spotStepError(item.id, draft) }))
      .find((item) => item.error);
    if (invalid?.error) {
      setTried(true);
      setDraft((current) => ({ ...current, step: invalid.id }));
      requestAnimationFrame(() => (document.querySelector<HTMLElement>('main [aria-invalid="true"]') ?? document.getElementById(`spot-${invalid.id}`))?.focus());
      return;
    }
    if (draft.step !== "deposit") {
      const review = spotSteps.findIndex((item) => item.id === "review");
      const canReturn = returnToReview && !spotSteps.slice(0, review).some((item) => spotStepError(item.id, draft));
      if (draft.step === "app") {
        inFlight.current = true;
        setAppIdCheck(null);
        try {
          const exists = (await appId.refetch({ throwOnError: true })).data;
          if (!mounted.current) return;
          if (typeof exists !== "boolean") throw new Error("Spot availability is unavailable.");
          if (exists) {
            setTried(true);
            setAppIdCheck({ name: draft.appName, kind: "taken" });
            requestAnimationFrame(() => document.getElementById("spot-app")?.focus());
          } else {
            if (isLocalTestPartner(draft.appName) && !draft.localTestPartnerId) setDraft(current => ({ ...current, localTestPartnerId: generateLocalTestPartnerId("spot") }));
            inFlight.current = false;
            navigate(canReturn ? review : index + 1);
          }
        } catch {
          if (mounted.current) setAppIdCheck({ name: draft.appName, kind: "unavailable" });
        } finally { inFlight.current = false; }
        return;
      }
      navigate(canReturn ? review : index + 1); return;
    }
    if (fee.payment?.state !== "paid" || !fee.payment.id || !fee.payment.token) {
      inFlight.current = true; setPaymentError("");
      try { await fee.prepare(); }
      catch (cause) { if (mounted.current) setPaymentError(cause instanceof Error ? cause.message : "Couldn’t check your payment. Try again."); }
      finally { inFlight.current = false; }
      return;
    }
    await submit(draft, { id: fee.payment.id, token: fee.payment.token });
  }

  function acceptPolicy(accepted: boolean) {
    if (busy || saved || inFlight.current) return;
    setDraft((current) => ({ ...current, policyAccepted: accepted }));
  }
  function reset() {
    if (busy || inFlight.current) return false;
    // Start over can unmount Spot before its persistence effect runs.
    safeStorage.removeItem(SPOT_DRAFT_KEY);
    resetSubmission();
    setDraft(emptySpotDraft());
    setTried(false);
    setReturnToReview(false);
    dismissSaveError();
    const url = new URL(window.location.href);
    url.searchParams.set("setup", "spot");
    window.history.replaceState(window.history.state, "", url);
    return true;
  }
  function resetSubmittedForHome() {
    if (!saved || busy || inFlight.current) return;
    safeStorage.removeItem(SPOT_DRAFT_KEY);
    resetSubmission();
    setDraft(emptySpotDraft());
    setTried(false);
    setReturnToReview(false);
    dismissSaveError();
  }
  const progress = spotSteps.map((item, position) => ({
    name: item.name, target: position, active: position === index,
    done: position < index && !spotStepError(item.id, draft),
    disabled: busy || position > index,
  }));
  function fillWallet(address: string, scope: string) {
    if (inFlight.current) return;
    setDraft((current) => current.step === "wallet" && JSON.stringify(current) === scope
      ? { ...current, feesWallet: address, policyAccepted: false } : current);
  }
  return { draft, saved, step, index, error, headingRef, progress, update, selectIntegration, navigate, next, acceptPolicy, reset, resetSubmittedForHome, busy, submitting, checkingAppId, fee, paymentError,
    appIdUnavailable: draft.step === "app" && appIdCheck?.name === draft.appName && appIdCheck.kind === "unavailable",
    fillWallet, onWalletBusyChange: setWalletBusy, returnToReview: returnToReview && draft.step !== "review",
    // While editing from Review, Back returns there once the edited step is valid again.
    back: () => {
      const review = spotSteps.findIndex((item) => item.id === "review");
      if (returnToReview && draft.step !== "review" && !spotSteps.slice(0, review).some((item) => spotStepError(item.id, draft))) navigate(review);
      else if (index > 0) navigate(index - 1);
      else return false;
      return true;
    },
    edit: (id: SpotStep, field?: string) => {
      if (busy || saved || inFlight.current) return;
      editFocus.current = field ?? null;
      setReturnToReview(true);
      navigate(spotSteps.findIndex((item) => item.id === id));
    } };
}
