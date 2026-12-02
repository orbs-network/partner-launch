import { trackSetupSubmission } from "@/lib/telemetry/analytics";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAccount, useConfig } from "wagmi";
import { getAccount, signMessage } from "wagmi/actions";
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
import { useStepBusy } from "./useStepBusy";
import { fundingError } from "../funding";
import { hasExactDepositRecovery, targetFor, PERPS_DEPOSIT_AMOUNT } from "../perps-deposit";
import { AffiliateIdError, checkAffiliateAvailability, createWorkspaceAffiliate } from "../perps-affiliate";
import { walletRequestsOptions } from "@/features/pending-requests/wallet-requests-query";
import { useDepositProgress } from "./useDepositProgress";
import type { PerpsSubmissionProof } from "../affiliate-authorization";

export function useSetupSubmission({ onBusyChange, onComplete }: { onBusyChange: (busy: boolean) => void; onComplete: () => void }) {
  const config = useConfig();
  const queryClient = useQueryClient();
  const wallet = useAccount();
  const mounted = useMountedRef();
  const [phase, setPhase] = useState<string | null>(null);
  const [affiliateError, setAffiliateError] = useState<{ id: string; message: string } | null>(null);
  const inFlight = useRef(false);
  const requestAttempt = useRef(createRequestAttempt());
  const enabledTrading = useRef<string | null>(null);
  const affiliateProof = useRef<{ scope: string; proof: PerpsSubmissionProof } | null>(null);
  const delivered = useRef<{ scope: string; submittedAt: string } | null>(null);
  const toastPrefix = useId();
  const attempt = useRef({ sequence: 0, id: undefined as string | undefined, succeeded: false, hash: "" });
  const depositProgress = useDepositProgress(() => attempt.current.id);
  useEffect(() => () => {
    if (attempt.current.id && !attempt.current.succeeded) toast.dismiss(attempt.current.id);
  }, []);
  const reportError = useCallback((cause: unknown) => {
    if (!mounted.current) return;
    depositProgress.setProgress(null);
    const message = fundingError(cause);
    if (cause instanceof AffiliateIdError) { if (attempt.current.id) toast.dismiss(attempt.current.id); setAffiliateError({ id: useOnboardingStore.getState().partnerName, message }); return; }
    if (cause instanceof UserRejectedRequestError || cause instanceof BaseError && cause.walk(error => error instanceof UserRejectedRequestError)) {
      toast.error("Wallet request was cancelled", { id: attempt.current.id, description: "Please try again when you’re ready." });
      return;
    }
    toast.error(message.length > 220 ? "We couldn’t submit your setup. Please try again." : message, { id: attempt.current.id });
  }, [mounted, depositProgress]);
  const mutation = useMutation({
    retry: false,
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
      const scope = `${expectedHash}:${address.toLowerCase()}:${draft.contact ?? ""}:${draft.integrationMode ?? "legacy"}:${draft.appUrl ?? ""}`;
      const request = requestAttempt.current(scope);
      depositProgress.start({ step: "checking", approvalRequired: false, depositRequired: false });
      if (mounted.current) setPhase("Checking affiliate availability…");
      // Reuse the connected-wallet query; only fetch if no result is cached.
      // Referral availability is always checked fresh before any wallet transaction.
      const workspaceOptions = walletRequestsOptions(address);
      const workspaceCheck = queryClient.fetchQuery({ ...workspaceOptions, staleTime: 0 });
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
      if (!useBalance && (!savedDeposit || !draft.perpsDepositScope || savedDeposit.chainId !== selectedChain.id || savedDeposit.payer.toLowerCase() !== address.toLowerCase() || !hasExactDepositRecovery(selectedChain.id, address, draft.perpsDepositScope, savedDeposit.hash)))
        throw new Error("Reconnect the wallet used for the deposit or return to the deposit step to recover it.");
      const showProgress = (value: Parameters<typeof depositProgress.setProgress>[0]) => {
        if (!mounted.current || !value) return;
        depositProgress.setProgress(value);
      };
      let depositRollup: `0x${string}` | undefined;
      const depositTxHash = useBalance ? undefined : savedDeposit?.hash;
      if (!alreadyRegistered) {
        const target = await targetFor(selectedChain.id);
        assertCurrent();
        depositRollup = target.rollup;
      }
      assertCurrent();
      if (!alreadyRegistered) {
        if (!depositRollup) throw new Error("The verified deposit target is unavailable. Please retry.");
        assertCurrent();
        const tradingScope = `${selectedChain.id}:${address.toLowerCase()}:${depositRollup.toLowerCase()}`;
        const proof = await createWorkspaceAffiliate({ config, chainId: selectedChain.id, payer: address, affiliateId: draft.partnerName, rollup: depositRollup, assertCurrent,
          tradingEnabled: enabledTrading.current === tradingScope, onTradingEnabled: () => { enabledTrading.current = tradingScope; }, onProgress: step => {
          showProgress({ approvalRequired: false, affiliateRequired: true, tradingRequired: true, depositRequired: false, step });
        } });
        affiliateProof.current = { scope, proof };
      }
      assertCurrent();
      const savedProof = affiliateProof.current?.scope === scope ? affiliateProof.current.proof : undefined;
      const sending = () => {
        if (!mounted.current) return;
        depositProgress.setProgress(null);
        setPhase("sending");
        toast.loading("Sending your setup to the team…", { id: attempt.current.id });
      };
      if (delivered.current?.scope === scope) sending();
      const delivery = delivered.current?.scope === scope ? delivered.current : await trackSetupSubmission(
        { product: "perps", ...perpsStoryDetails(draft), walletAddress: address },
        () => submitPerps(draft, address, depositTxHash, assertCurrent, request, args => {
          showProgress({ step: "setup-sign", approvalRequired: false, depositRequired: false });
          if (mounted.current) setPhase("Confirm your setup in your wallet…");
          return signMessage(config, args);
        }, savedProof, sending,
          proof => { affiliateProof.current = { scope, proof }; }));
      delivered.current = { scope, submittedAt: delivery.submittedAt };
      void queryClient.invalidateQueries({ queryKey: ["wallet-requests"] });
      assertCurrent();
      useOnboardingStore.getState().setSetupRequestReceipt({
        requestId: crypto.randomUUID(), partnerId: draft.partnerName, status: "pending-review", mock: true,
        transport: "local", setupHash: expectedHash, receivedAt: delivery.submittedAt,
        notification: "telegram", verification: "unsigned", ownerWallet: address, affiliateId: draft.partnerName,
      });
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
    onSettled: () => { inFlight.current = false; if (mounted.current) { setPhase(null); depositProgress.setProgress(null); } },
  });
  const { awaitingConnection, requestFunding } = useFundingConnection({ operationInFlightRef: inFlight, onFunding: mutation.mutate, onError: reportError });
  const busy = mutation.isPending || awaitingConnection || wallet.status === "connecting" || wallet.status === "reconnecting";
  useStepBusy(busy, onBusyChange);
  return {
    busy,
    affiliateError,
    depositProgress: depositProgress.progress,
    progressOpen: depositProgress.open,
    closeProgress: depositProgress.close,
    reopenProgress: depositProgress.reopen,
    phase: awaitingConnection || wallet.status === "connecting" || wallet.status === "reconnecting" ? "connecting" as const : phase,
    save: () => {
      if (inFlight.current) return;
      const draft = useOnboardingStore.getState();
      setAffiliateError(null);
      if (attempt.current.id) toast.dismiss(attempt.current.id);
      attempt.current = { id: `deposit-save-${toastPrefix}-${attempt.current.sequence + 1}`, sequence: attempt.current.sequence + 1, succeeded: false, hash: setupHash(draft) };
      inFlight.current = true;
      if (getAccount(config).status !== "connected") toast.loading("Connect your wallet to continue…", { id: attempt.current.id });
      requestFunding({ revision: draft.revision, partnerId: draft.partnerName, amount: PERPS_DEPOSIT_AMOUNT, modalSeen: false });
    },
  };
}
