import { trackSetupSubmission } from "@/lib/telemetry/analytics";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAccount, useConfig } from "wagmi";
import { getAccount } from "wagmi/actions";
import { BaseError, UserRejectedRequestError } from "viem";
import { toast } from "sonner";
import { chainById } from "@/config/chains";
import { perpsStoryDetails } from "../story-details";
import { useOnboardingStore } from "../store";
import { setupHash } from "../setup-submission";
import { submitPerps } from "../submit-perps";
import { createRequestAttempt } from "../request-attempt";
import { TERMS_VERSION } from "../terms-policy";
import { FUNDING_STEP, onboardingStepOrder } from "../onboarding-steps";
import { getStepError } from "../validation";
import type { FundingIntent } from "../funding-execution";
import { useFundingConnection } from "./useFundingConnection";
import { useMountedRef } from "./useMountedRef";
import { fundingError } from "../funding";
import { hasExactDepositRecovery, depositTargetOptions, PERPS_DEPOSIT_AMOUNT } from "../perps-deposit";
import { AffiliateIdError, checkAffiliateAvailability, createWorkspaceAffiliate } from "../perps-affiliate";
import { walletRequestsOptions } from "@/features/pending-requests/wallet-requests-query";
import { useDepositProgress } from "./useDepositProgress";

export function useSetupSubmission({ onSubmittingChange, onComplete }: { onSubmittingChange: (busy: boolean) => void; onComplete: () => void }) {
  const config = useConfig();
  const queryClient = useQueryClient();
  const wallet = useAccount();
  const mounted = useMountedRef();
  const [phase, setPhase] = useState<string | null>(null);
  const [affiliateError, setAffiliateError] = useState<{ id: string; message: string } | null>(null);
  const inFlight = useRef(false);
  const requestAttempt = useRef(createRequestAttempt());
  const registration = useRef<{ requestId: string; rollup: string; expiresAt: number } | null>(null);
  const delivered = useRef<{ scope: string; submittedAt: string } | null>(null);
  const toastPrefix = useId();
  const attempt = useRef({ sequence: 0, id: undefined as string | undefined, succeeded: false, sending: false, hash: "" });
  const depositProgress = useDepositProgress(() => attempt.current.id);
  function showSendingToast() {
    if (attempt.current.sending) return;
    depositProgress.setProgress(null);
    attempt.current.sending = true;
    toast.loading("Sending your setup to the team…", { id: attempt.current.id });
  }
  useEffect(() => () => {
    if (attempt.current.id && !attempt.current.succeeded) toast.dismiss(attempt.current.id);
    onSubmittingChange(false);
  }, [onSubmittingChange]);
  const reportError = useCallback((cause: unknown) => {
    if (!mounted.current) return;
    depositProgress.setProgress(null);
    const message = fundingError(cause);
    if (cause instanceof AffiliateIdError) {
      if (attempt.current.id) toast.dismiss(attempt.current.id);
      setAffiliateError({ id: useOnboardingStore.getState().partnerName, message });
      const draft = useOnboardingStore.getState();
      void queryClient.invalidateQueries({ queryKey: ["existing-perps-affiliate", wallet.address?.toLowerCase(), draft.chainId] });
      return;
    }
    const feedback = { id: attempt.current.id, duration: 6000, dismissible: true, closeButton: true, action: undefined };
    if (cause instanceof UserRejectedRequestError || cause instanceof BaseError && cause.walk(error => error instanceof UserRejectedRequestError)) {
      toast.error("Wallet request was cancelled", { ...feedback, description: "Please try again when you’re ready." });
      return;
    }
    toast.error(message.length > 220 ? "We couldn’t submit your setup. Please try again." : message, feedback);
  }, [mounted, depositProgress, queryClient, wallet.address]);
  const mutation = useMutation({
    retry: false, networkMode: "always",
    mutationFn: async (intent: FundingIntent) => {
      const draft = useOnboardingStore.getState();
      const account = getAccount(config);
      if (account.status !== "connected" || !account.address) throw new Error("Connect your wallet to continue.");
      const address = account.address;
      const expectedHash = attempt.current.hash;
      const assertCurrent = () => {
        const current = useOnboardingStore.getState();
        const live = getAccount(config);
        if (!mounted.current || current.revision !== intent.revision || current.partnerName !== intent.partnerId || setupHash(current) !== expectedHash ||
          live.status !== "connected" || live.address?.toLowerCase() !== address.toLowerCase() || live.connector?.uid !== account.connector.uid)
          throw new Error("Your wallet or setup changed. Check your details and try again.");
      };
      assertCurrent();
      if (draft.chainIds.length !== 1) throw new Error("Choose one network for this setup.");
      const selectedChain = chainById(draft.chainIds[0]);
      if (!selectedChain) throw new Error("Choose a supported network for this setup.");
      const invalid = onboardingStepOrder.filter(step => step !== FUNDING_STEP).map(step => getStepError(step, draft)).find(Boolean);
      if (invalid) throw new Error(invalid);
      if (draft.termsAcceptedVersion !== TERMS_VERSION) throw new Error("Accept the terms before saving your setup.");
      const scope = JSON.stringify([expectedHash, address.toLowerCase(), draft.contact, draft.integrationMode, draft.appUrl,
        draft.perpsDeposit?.hash, draft.perpsBalanceSkip?.payer]);
      const request = requestAttempt.current(scope);
      function saveReceipt(submittedAt: string) {
        useOnboardingStore.getState().setSetupRequestReceipt({
          requestId: request.requestId, partnerId: draft.partnerName, status: "created", mock: true,
          transport: "local", setupHash: expectedHash, receivedAt: submittedAt,
          notification: "telegram", verification: "unsigned", ownerWallet: address, affiliateId: draft.partnerName,
        });
      }
      if (delivered.current?.scope === scope) {
        saveReceipt(delivered.current.submittedAt);
        return;
      }
      depositProgress.start(null);
      // Refresh stale workspaces and always recheck referral availability before signing.
      const workspaceOptions = walletRequestsOptions(address);
      const workspaceCheck = queryClient.fetchQuery(workspaceOptions);
      const [workspaces, alreadyRegistered] = await Promise.all([
        workspaceCheck,
        checkAffiliateAvailability(selectedChain.id, address, draft.partnerName),
      ]);
      assertCurrent();
      if (queryClient.getQueryState(workspaceOptions.queryKey)?.status === "error")
        throw new Error("Couldn’t check your workspaces. Refresh and try again.");
      if (workspaces.perpsIds.some(id => id !== request.requestId))
        throw new Error("This wallet already has a Perps workspace. Open it from My workspaces.");
      const savedDeposit = draft.perpsDeposit;
      const useBalance = !!draft.perpsBalanceSkip && draft.perpsBalanceSkip.chainId === selectedChain.id && draft.perpsBalanceSkip.payer.toLowerCase() === address.toLowerCase();
      const confirmedDeposit = savedDeposit && draft.perpsDepositScope && savedDeposit.chainId === selectedChain.id &&
        savedDeposit.payer.toLowerCase() === address.toLowerCase() &&
        hasExactDepositRecovery(selectedChain.id, address, draft.perpsDepositScope, savedDeposit.hash);
      if (!useBalance && !confirmedDeposit)
        throw new Error("Reconnect the wallet used for the deposit or return to the deposit step to recover it.");
      const depositTxHash = confirmedDeposit ? savedDeposit.hash : undefined;
      if (!alreadyRegistered) {
        if (attempt.current.sending) {
          toast.dismiss(attempt.current.id);
          attempt.current.sending = false;
        }
        const target = await queryClient.fetchQuery({ ...depositTargetOptions(selectedChain.id), staleTime: 0 });
        assertCurrent();
        await createWorkspaceAffiliate({ config, chainId: selectedChain.id, payer: address, affiliateId: draft.partnerName, rollup: target.rollup, assertCurrent,
          tradingEnabled: registration.current?.requestId === request.requestId && registration.current.rollup === target.rollup && registration.current.expiresAt > Date.now(),
          onTradingEnabled: expiresAt => { registration.current = { requestId: request.requestId, rollup: target.rollup, expiresAt }; },
          onTradingExpired: () => { registration.current = null; },
          onProgress: step => {
            if (!mounted.current) return;
            if (step === "affiliate-submit") showSendingToast();
            else depositProgress.setProgress({ approvalRequired: false, affiliateRequired: true, tradingRequired: true, depositRequired: false, step });
          },
        });
      }
      assertCurrent();
      queryClient.setQueryData(["existing-perps-affiliate", address.toLowerCase(), selectedChain.id], draft.partnerName.toUpperCase());
      setPhase("sending");
      showSendingToast();
      const delivery = await trackSetupSubmission(
        { product: "perps", ...perpsStoryDetails(draft), walletAddress: address },
        () => submitPerps(draft, address, depositTxHash, assertCurrent, request));
      delivered.current = { scope, submittedAt: delivery.submittedAt };
      void queryClient.invalidateQueries({ queryKey: workspaceOptions.queryKey });
      assertCurrent();
      saveReceipt(delivery.submittedAt);
      assertCurrent();
    },
    onSuccess: async () => {
      if (!mounted.current) { if (attempt.current.id) toast.dismiss(attempt.current.id); return; }
      onComplete();
      const currentDraft = useOnboardingStore.getState();
      if (currentDraft.completed) {
        attempt.current.succeeded = true;
      }
      if (attempt.current.id) toast.dismiss(attempt.current.id);
    },
    onError: async (cause) => {
      reportError(cause);
    },
    onSettled: () => {
      inFlight.current = false;
      if (mounted.current) { onSubmittingChange(false); setPhase(null); depositProgress.setProgress(null); }
    },
  });
  const { awaitingConnection, requestFunding } = useFundingConnection({ operationInFlightRef: inFlight, onFunding: mutation.mutate, onError: message => { onSubmittingChange(false); reportError(message); } });
  const busy = mutation.isPending || awaitingConnection || wallet.status === "connecting" || wallet.status === "reconnecting";
  return {
    busy,
    affiliateError,
    depositProgress: depositProgress.progress,
    progressOpen: depositProgress.open,
    closeProgress: depositProgress.close,
    phase: awaitingConnection || wallet.status === "connecting" || wallet.status === "reconnecting" ? "connecting" as const : phase,
    save: (walletHasAffiliateId: boolean) => {
      if (inFlight.current) return;
      const draft = useOnboardingStore.getState();
      setAffiliateError(null);
      if (attempt.current.id) toast.dismiss(attempt.current.id);
      attempt.current = { id: `deposit-save-${toastPrefix}-${attempt.current.sequence + 1}`, sequence: attempt.current.sequence + 1, succeeded: false, sending: false, hash: setupHash(draft) };
      inFlight.current = true;
      onSubmittingChange(true);
      if (getAccount(config).status !== "connected") depositProgress.start({ step: "connecting", approvalRequired: false, depositRequired: false });
      else if (walletHasAffiliateId) showSendingToast();
      requestFunding({ revision: draft.revision, partnerId: draft.partnerName, amount: PERPS_DEPOSIT_AMOUNT, modalSeen: false });
    },
  };
}
