import { mockMode } from "@/features/onboarding/mock/mode";
import { signMockAction } from "../mock/sign-action";
import { perpsDepositStatusOptions } from "./usePerpsDeposits";
import { trackSetupSubmission } from "@/lib/telemetry/analytics";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAccount, useConfig } from "wagmi";
import { getAccount } from "wagmi/actions";
import { isHash, keccak256, stringToHex, type Hash, BaseError, UserRejectedRequestError } from "viem";
import { chainById } from "@/config/chains";
import { perpsStoryDetails } from "../story-details";
import { useOnboardingStore } from "../store";
import { setupHash } from "../setup-submission";
import { submitPerps } from "../submit-perps";
import { clearPerpsRequestAttempt, perpsRequestAttempt } from "../perps-request-attempt";
import { subpartnerIdPattern } from "../subpartner-registration";
import { existingReferralMessage } from "../affiliate-id";
import { blocksPerpsWorkspace } from "../perps-referral-policy";
import { existingAffiliateOptions } from "../existing-affiliate-query";
import { TERMS_VERSION } from "../terms-policy";
import { BUILD_UI_STEP, FUNDING_STEP, onboardingStepOrder } from "../onboarding-steps";
import { getStepError } from "../validation";
import type { FundingIntent } from "../funding-execution";
import { useFundingConnection } from "./useFundingConnection";
import { useMountedRef } from "./useMountedRef";
import { fundingError } from "../funding";
import { PERPS_DEPOSIT_AMOUNT } from "../perps-deposit";
import { AffiliateIdError, signWorkspaceSubpartner } from "../perps-affiliate";
import { refreshAfterWorkspaceCreation, walletRequestsOptions } from "@/features/pending-requests/wallet-requests-query";

export type SubmissionPhase = { stage: "checking" | "connecting" | "sending" }
  | { stage: "switching" | "signing"; code: string; fee: number; depositNetwork: string };

export function useSetupSubmission({ confirmedHash, manualCreditId, onSubmittingChange, onComplete }: { manualCreditId?: string; confirmedHash?: Hash; onSubmittingChange: (busy: boolean) => void; onComplete: () => void }) {
  const config = useConfig();
  const queryClient = useQueryClient();
  const wallet = useAccount();
  const mounted = useMountedRef();
  const [phase, setPhase] = useState<SubmissionPhase | null>(null);
  const toastId = useId();
  const loadingToast = useRef(false);
  const inFlight = useRef(false);
  const delivered = useRef<{ scope: string; notified: boolean; notificationSkipped: boolean; depositHash?: Hash; creditId?: string; submittedAt: string; code: string; registered: boolean; requestId: string } | null>(null);
  const attemptHash = useRef("");
  useEffect(() => () => onSubmittingChange(false), [onSubmittingChange]);
  useEffect(() => () => {
    if (loadingToast.current) toast.dismiss(toastId);
  }, [toastId]);
  const reportError = useCallback((cause: unknown) => {
    if (!mounted.current) return;
    const cancelled = cause instanceof UserRejectedRequestError || cause instanceof BaseError && cause.walk(error => error instanceof UserRejectedRequestError);
    loadingToast.current = false;
    toast.error(cancelled ? "Wallet request cancelled. You can sign again when you’re ready." : fundingError(cause), { id: toastId, duration: 6000, dismissible: true, closeButton: true });
  }, [mounted, toastId]);
  const mutation = useMutation({
    mutationKey: ["create-perps-workspace"],
    retry: false, networkMode: "always",
    mutationFn: async (intent: FundingIntent) => {
      const draft = useOnboardingStore.getState();
      const account = getAccount(config);
      if (account.status !== "connected" || !account.address) throw new Error("Connect your wallet to continue.");
      const address = account.address;
      if (draft.revenueWallet.toLowerCase() !== address.toLowerCase()) throw new Error("Your connected wallet changed. Review your revenue wallet and try again.");
      const expectedHash = attemptHash.current;
      const assertCurrent = () => {
        const current = useOnboardingStore.getState();
        const live = getAccount(config);
        if (!mounted.current || current.revision !== intent.revision || current.partnerName !== intent.partnerId || current.contact !== draft.contact || setupHash(current) !== expectedHash ||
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
      if (mockMode) {
        if (!queryClient.getQueryData(perpsDepositStatusOptions(selectedChain.id, address).queryKey)?.hasDeposited)
          throw new Error("Complete your deposit to continue.");
        setPhase({ stage: "signing", code: draft.partnerName, fee: draft.builderFeeTenthsBps ?? 0, depositNetwork: selectedChain.name });
        await signMockAction(config, address, "perps", "Create workspace", draft.partnerName, selectedChain.id);
        assertCurrent();
        return;
      }
      const attemptScope = (hash: string) => JSON.stringify([hash, address.toLowerCase(), draft.contact, draft.integrationMode, draft.appUrl]);
      const scope = attemptScope(expectedHash);
      function saveReceipt(requestId: string, submittedAt: string, code: string, registered: boolean, depositHash: Hash | undefined, notified: boolean, notificationSkipped: boolean, creditId?: string) {
        const current = useOnboardingStore.getState();
        current.setPartnerName(code, registered ? "wallet" : "generated", "lookup");
        const finalDraft = useOnboardingStore.getState();
        if (finalDraft.partnerName !== code) throw new Error("Could not save your Dex ID. Open My setups to view it.");
        finalDraft.setSetupRequestReceipt({
          requestId, partnerId: code, status: "created", mock: false,
          transport: notified ? "telegram" : "server", setupHash: setupHash(finalDraft), receivedAt: submittedAt,
          ...(notificationSkipped ? { notificationSkipped: true as const } : {}),
          ...(notified ? { notification: "telegram" as const } : {}), verification: "signed-registration", ...(creditId ? { manualCreditId: creditId } : { verifiedDepositHash: depositHash }), ownerWallet: address, affiliateId: code,
          ...(!registered ? { subpartnerRegistration: true as const } : {}),
        });
      }
      if (delivered.current?.scope === scope) {
        saveReceipt(delivered.current.requestId, delivered.current.submittedAt, delivered.current.code, delivered.current.registered, delivered.current.depositHash, delivered.current.notified, delivered.current.notificationSkipped, delivered.current.creditId);
        return;
      }
      const request = perpsRequestAttempt(scope);
      // Reuse the checks that enabled Submit setup.
      const workspaceOptions = walletRequestsOptions(address);
      const workspaceCheck = queryClient.fetchQuery(workspaceOptions);
      const [workspaces, ownedCode] = await Promise.all([
        workspaceCheck,
        queryClient.fetchQuery(existingAffiliateOptions(address)),
      ]);
      assertCurrent();
      if (queryClient.getQueryState(workspaceOptions.queryKey)?.status === "error")
        throw new Error("Couldn’t check your setups. Refresh and try again.");
      if (workspaces.perpsIds.some(id => id !== request.requestId))
        throw new Error("This wallet already has a Perps setup. Open it from My setups.");
      // A prior acknowledgement can be lost after the workspace commits. Resubmit its
      // exact ID with the retained credentials so the server can confirm that delivery.
      const prior = workspaces.requests.find(item => item.id === request.requestId && item.kind === "perps");
      const deliveredCode = prior?.kind === "perps" ? prior.affiliateId : undefined;
      const depositTxHash = prior?.kind === "perps" && prior.depositTxHash && isHash(prior.depositTxHash) ? prior.depositTxHash : confirmedHash;
      const creditId = depositTxHash ? undefined : manualCreditId;
      if (!depositTxHash && !creditId) throw new Error("Wait for your deposit to be verified before submitting your setup.");
      // Reuse the exact Dex ID when recovering an earlier submission.
      const code = deliveredCode ?? ownedCode ?? draft.proposedDexId ?? ("SP-" + keccak256(stringToHex(request.requestId)).slice(2, 26).toUpperCase());
      if (!code) throw new Error("Could not confirm your Dex ID. Try again.");
      const submittedDraft = { ...draft, partnerName: code };
      const delivery = await trackSetupSubmission(
        { product: "perps", ...perpsStoryDetails(submittedDraft), walletAddress: address, transactionHash: depositTxHash }, async () => {
          let registration: Awaited<ReturnType<typeof signWorkspaceSubpartner>> | undefined;
          if (!deliveredCode) {
            if (blocksPerpsWorkspace(ownedCode, window.location.search)) throw new Error(existingReferralMessage);
            if (draft.builderFeeTenthsBps == null) throw new Error("Choose your trading fee share before signing.");
            const fee = draft.builderFeeTenthsBps;
            registration = await signWorkspaceSubpartner(queryClient, config, address, fee, assertCurrent, code,
              stage => setPhase({ stage, code, fee, depositNetwork: selectedChain.name }));
          }
          assertCurrent();
          setPhase({ stage: "sending" });
          return submitPerps(submittedDraft, address, depositTxHash, assertCurrent, request, registration?.body, creditId).catch(error => {
            if (error instanceof AffiliateIdError) {
              assertCurrent();
              clearPerpsRequestAttempt();
              if (!ownedCode && draft.proposedDexId === code) {
                useOnboardingStore.setState({ proposedDexId: undefined });
                useOnboardingStore.getState().setStep(BUILD_UI_STEP);
                throw new Error("That Dex ID is taken. Copy the updated setup prompt before continuing.");
              }
            }
            throw error;
          });
        }, result => result.delivered);
      const registered = deliveredCode ? !subpartnerIdPattern.test(deliveredCode) : !!ownedCode;
      delivered.current = { scope, notified: delivery.delivered, notificationSkipped: delivery.notificationSkipped, depositHash: depositTxHash, creditId, submittedAt: delivery.submittedAt, code, registered, requestId: request.requestId };
      void refreshAfterWorkspaceCreation(queryClient, address);
      assertCurrent();
      saveReceipt(request.requestId, delivery.submittedAt, code, registered, depositTxHash, delivery.delivered, delivery.notificationSkipped, creditId);
      delivered.current.scope = attemptScope(setupHash(useOnboardingStore.getState()));
    },
    onSuccess: async () => {
      if (!mounted.current) return;
      onComplete();
      const currentDraft = useOnboardingStore.getState();
      if (currentDraft.completed) {
        loadingToast.current = false;
        if (!mockMode) clearPerpsRequestAttempt();
        toast.success("Setup submitted", { id: toastId, duration: 4000, dismissible: true, closeButton: true });
      }
    },
    onError: async (cause) => {
      reportError(cause);
    },
    onSettled: () => {
      inFlight.current = false;
      if (mounted.current) { onSubmittingChange(false); setPhase(null); }
    },
  });
  const { awaitingConnection, requestFunding } = useFundingConnection({ operationInFlightRef: inFlight, onFunding: mutation.mutate, onError: message => { onSubmittingChange(false); setPhase(null); reportError(message); } });
  const busy = mutation.isPending || awaitingConnection || wallet.status === "connecting" || wallet.status === "reconnecting";
  return {
    busy,
    submitting: mutation.isPending,
    phase: awaitingConnection ? { stage: "connecting" as const } : phase,
    showProgressToast: () => {
      if (!inFlight.current) return;
      loadingToast.current = true;
      toast.loading("Submitting setup…", { id: toastId, duration: Infinity, dismissible: false, closeButton: false });
    },
    save: () => {
      if (inFlight.current) return;
      const draft = useOnboardingStore.getState();
      toast.dismiss(toastId);
      attemptHash.current = setupHash(draft);
      inFlight.current = true;
      onSubmittingChange(true);
      setPhase({ stage: "checking" });
      requestFunding({ revision: draft.revision, partnerId: draft.partnerName, amount: PERPS_DEPOSIT_AMOUNT, modalSeen: false });
    },
  };
}
