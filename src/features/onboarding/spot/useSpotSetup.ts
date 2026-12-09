import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useAccount, useConfig, useSignMessage } from "wagmi";
import { getAccount } from "wagmi/actions";
import { recoverSpotPayment } from "./recover-spot-payment";
import { generateSpotAppId } from "./app-id";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMountedRef } from "@/hooks/useMountedRef";
import { useStepHistory } from "@/hooks/useStepHistory";
import { focusStepStart } from "@/lib/step-focus";
import { generateLocalTestPartnerId, isLocalTestPartner } from "../local-test-partner";
import { emptySpotDraft, spotDraftPartnerId, spotStepError, spotStepsForMode } from "./spot-setup";
import { clearSpotDraft, clearSubmittedSpotAttempt, readSpotAttempt, readSpotDraft, rememberSpotAttempt, writeSpotDraft, type SpotDraftScope } from "./spot-draft-storage";
import { getAvailableSpotAppId } from "./spot-app-id-availability";
import { useSpotSubmission } from "./useSpotSubmission";
import { SpotPaymentError } from "./spot-payment-client";
import { useSpotDeploymentFee } from "./useSpotDeploymentFee";
import type { SpotEditableField } from "./spot-setup";

export function useSpotSetup(disabled: boolean, connectedAddress: string | undefined, disconnected: boolean, scope: SpotDraftScope) {
  const config = useConfig();
  const { address } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const client = useQueryClient();
  const [recovering, setRecovering] = useState(false);
  const [draft, setDraft] = useState(() => readSpotDraft(scope));
  const [tried, setTried] = useState(false);
  const { appName, paymentId } = draft;
  const needsId = !!paymentId && !draft.partnerId && !draft.localTestPartnerId;
  const appId = useQuery({
    queryKey: ["spot-app-id-availability", appName, paymentId],
    queryFn: ({ signal }) => isLocalTestPartner(appName)
      ? generateLocalTestPartnerId("spot")
      : getAvailableSpotAppId(appName, signal),
    enabled: false,
    retry: 1,
    networkMode: "always",
  });
  const waitingForId = needsId && (draft.step === "build" || draft.step === "review" || draft.step === "deposit");
  const { refetch } = appId;
  const [lookupRetry, setLookupRetry] = useState(0);
  useEffect(() => {
    if (!needsId) return;
    let active = true;
    void refetch({ cancelRefetch: false }).then(result => {
      const partnerId = result.data;
      if (!active || !result.isSuccess || !partnerId) return;
      setDraft(current => current.paymentId === paymentId && current.appName === appName && !current.partnerId
        ? { ...current, partnerId, ...(isLocalTestPartner(appName) ? { localTestPartnerId: partnerId } : {}) }
        : current);
    });
    return () => { active = false; };
  }, [appName, paymentId, needsId, refetch, lookupRetry]);
  const inFlight = useRef(false);
  const mounted = useMountedRef();
  const { saved, submitting, submit, dismissSaveError, resetSubmission } = useSpotSubmission(inFlight);
  const paymentPartnerId = draft.paymentPartnerId ?? spotDraftPartnerId(draft);
  const fee = useSpotDeploymentFee(paymentPartnerId, draft.paymentId, !saved && !needsId && !!connectedAddress, draft.step === "deposit");
  const assignedId = fee.payment?.assignedPartnerId;
  if (!saved && assignedId && assignedId !== draft.partnerId) {
    setDraft({ ...draft, partnerId: assignedId, paymentPartnerId, step: "build", policyAccepted: false });
  }
  const paymentStarted = !saved && (fee.payment?.state === "pending" || fee.payment?.state === "paid");
  const busy = recovering || disabled || submitting || fee.busy || (draft.step === "deposit" && !needsId && appId.isFetching);
  // Keep an unfinished setup and its accepted terms bound to the same wallet shown in Review.
  const usesFeeWallet = draft.step !== "integration" && draft.step !== "app";
  const feesWallet = connectedAddress ?? (disconnected && draft.step === "wallet" ? "" : draft.feesWallet);
  if (usesFeeWallet && !saved && !busy && feesWallet.toLowerCase() !== draft.feesWallet.toLowerCase()) {
    setDraft({ ...draft, feesWallet, policyAccepted: false, step: draft.step === "deposit" ? "review" : draft.step });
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
    if (window.location.pathname === "/workspaces") return;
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
      ...(renamed ? { localTestPartnerId: undefined, partnerId: undefined, paymentPartnerId: undefined, paymentId: undefined, ...newAttempt } : {}),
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
    const position = spotSteps.findIndex((item) => item.id === (target === "url" ? "review" : target));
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
      setTried(true);
      setDraft((current) => ({ ...current, step: invalid.id }));
      requestAnimationFrame(() => (document.querySelector<HTMLElement>('main [aria-invalid="true"]') ?? document.getElementById(`spot-${invalid.id}`))?.focus());
      return;
    }
    if (draft.step !== "deposit") {
      navigate(index + 1);
      return;
    }
    if (!fee.statusError && fee.payment?.state === "paid" && fee.payment.id && fee.payment.token)
      await submit(draft, { id: fee.payment.id, token: fee.payment.token });
  }

  const checkEarlierPayment = !isLocalTestPartner(appName) && !!draft.partnerId &&
    draft.partnerId !== generateSpotAppId(appName) && fee.payment?.state === "unpaid";
  async function deposit(recoveryOnly = false) {
    if (busy || saved || inFlight.current || waitingForId || draft.step !== "deposit" ||
        !connectedAddress || draft.feesWallet.toLowerCase() !== connectedAddress.toLowerCase() ||
        spotSteps.some(item => spotStepError(item.id, draft))) return;
    inFlight.current = true;
    try {
      if (recoveryOnly && address && paymentId) {
        setRecovering(true);
        const assertCurrent = () => {
          if (!mounted.current || getAccount(config).address !== address) throw new Error("Reconnect the original payment wallet.");
        };
        const paid = await recoverSpotPayment(address, generateSpotAppId(appName), paymentId, signMessageAsync, assertCurrent);
        assertCurrent();
        if (paid) {
          client.setQueryData(["spot-deployment-fee", address.toLowerCase(), paid.requestedPartnerId, paymentId], paid);
          setDraft(current => ({ ...current, partnerId: paid.assignedPartnerId, paymentPartnerId: paid.requestedPartnerId,
            step: "build", policyAccepted: false }));
          toast.success("Recovered your earlier Spot fee. Review the original Partner ID.");
          return;
        }
      }
      if (recoveryOnly) {
        toast.info("No unused fee was found for this wallet and app name.");
        return;
      }
      await fee.deposit();
    }
    catch (cause) {
      if (!mounted.current) return;
      if (!(cause instanceof SpotPaymentError && cause.code === "spot_app_id_taken")) throw cause;
      try {
        const partnerId = (await appId.refetch({ throwOnError: true })).data;
        if (!partnerId || !mounted.current) return;
        const paymentId = crypto.randomUUID();
        setDraft(current => ({ ...current, partnerId, paymentId, paymentPartnerId: undefined,
          ...(isLocalTestPartner(draft.appName) ? { localTestPartnerId: partnerId } : {}),
          policyAccepted: false, step: "build" }));
        toast.info(`Your Spot Partner ID is now ${partnerId}. Use the updated integration prompt.`);
      } catch { throw new Error("Couldn’t update your Spot Partner ID. Try again."); }
    } finally { inFlight.current = false; if (mounted.current) setRecovering(false); }
  }

  function acceptPolicy(accepted: boolean) {
    if (busy || saved || inFlight.current) return;
    setDraft((current) => ({ ...current, policyAccepted: accepted }));
  }
  function reset() {
    if (busy || inFlight.current) return false;
    if (!saved && (paymentStarted || draft.step === "deposit")) rememberSpotAttempt(scope.wallet, draft);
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
  return { draft, saved, step, index, error, headingRef, progress, update, selectIntegration, navigate, next, acceptPolicy, reset, resetSubmittedForHome, busy, submitting, waitingForId, fee, deposit, paymentStarted, checkEarlierPayment, recovering,
    appIdUnavailable: appId.isError && !appId.isFetching, retryAppId: () => setLookupRetry(value => value + 1),
    back: () => {
      if (index === 0) return false;
      navigate(index - 1);
      return true;
    } };
}
