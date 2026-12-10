import { SETUPS_PATH } from "@/config/routes";
import type { SpotFeeQuote } from "./spot-fee-quote";
import { mockMode } from "@/features/onboarding/mock/mode";
import { signMockAction } from "../mock/sign-action";
import { FUNDING_CHAIN_ID } from "@/config/funding";
import { useEffect, useRef, useState } from "react";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useConfig } from "wagmi";
import type { Address, Hash } from "viem";
import { prepareSpotSetup, spotDraftPartnerId } from "./spot-setup";
import { spotWorkspaceMessage, type SpotFeeReference } from "./spot-workspace-signature";
import { getAccount, signMessage } from "wagmi/actions";
import { toast } from "sonner";
import { refreshAfterWorkspaceCreation } from "@/features/pending-requests/wallet-requests-query";
import { useMountedRef } from "@/hooks/useMountedRef";
import { trackSetupSubmission } from "@/lib/telemetry/analytics";
import { spotStoryDetails } from "../story-details";
import { rememberClaimedSpotFee, type WalletSpotPayments } from "./spot-payment-client";
import { SpotIdUnavailable, submitSpot } from "./submit-spot";
import type { RefObject } from "react";
import type { SpotDraft, SpotSetupSnapshot } from "./spot-setup";
import { userErrorMessage } from "@/lib/error-message";

type PaidFee = SpotFeeReference & { id: string; tag?: Hash | null; quote?: SpotFeeQuote };
export type SpotSubmissionPhase = "signing" | "sending";

export function useSpotSubmission(inFlightRef: RefObject<boolean>) {
  const config = useConfig();
  const queryClient = useQueryClient();
  const { openConnectModal } = useConnectModal();
  const mounted = useMountedRef();
  const delivered = useRef<{ scope: string; snapshot: Omit<SpotSetupSnapshot, "transport"> } | null>(null);
  const submissionToast = useRef<{ id: string | number; succeeded: boolean } | null>(null);
  const [saved, setSaved] = useState<Omit<SpotSetupSnapshot, "transport"> | null>(null);
  const [phase, setPhase] = useState<SpotSubmissionPhase | null>(null);
  const submission = useMutation({
    mutationKey: ["create-spot-workspace"],
    networkMode: "always",
    retry: false,
    mutationFn: async ({ draft, ownerWallet, connectorId, payment, toastId }: {
      draft: SpotDraft; ownerWallet: Address; connectorId: string; payment?: PaidFee; toastId: string | number;
    }) => {
      const assertCurrent = () => {
        const live = getAccount(config);
        if (!mounted.current || !live.isConnected || live.address?.toLowerCase() !== ownerWallet.toLowerCase() ||
            live.connector?.uid !== connectorId) throw new Error("Reconnect the Spot setup owner wallet and try again.");
      };
      assertCurrent();
      const issuedAt = new Date().toISOString();
      // Spot onboarding submits only the connected owner, including for older drafts.
      const details = { ...prepareSpotSetup(draft), ownerWallets: [] };
      if (mockMode) {
        setPhase("signing");
        await signMockAction(config, ownerWallet, "spot", "Create workspace", spotDraftPartnerId(draft), FUNDING_CHAIN_ID);
        assertCurrent();
        return { ...details, partnerId: spotDraftPartnerId(draft) };
      }
      if (!payment) throw new Error("Complete the deployment fee before submitting your setup.");
      const message = spotWorkspaceMessage(details, { payer: ownerWallet, partnerId: spotDraftPartnerId(draft),
        ...payment, requestId: payment.id, origin: window.location.origin, issuedAt });
      return trackSetupSubmission({ product: "spot", ...spotStoryDetails(draft), chainId: FUNDING_CHAIN_ID,
        walletAddress: ownerWallet, transactionHash: payment.hash }, async () => {
        setPhase("signing");
        const signature = await signMessage(config, { account: ownerWallet, message });
        assertCurrent();
        setPhase("sending");
        toast.loading("Submitting your Spot setup…", { id: toastId, duration: Infinity, dismissible: false, closeButton: false });
        return submitSpot(draft, ownerWallet, { requestId: payment.id, manualCreditId: payment.manualCreditId, paymentHash: payment.hash,
          paymentTag: payment.tag, paymentQuote: payment.quote }, { issuedAt, signature });
      }, result => result.transport === "telegram");
    },
  });
  useEffect(() => () => {
    const current = submissionToast.current;
    if (current && !current.succeeded) toast.dismiss(current.id);
  }, []);
  function dismissSaveError() {
    const current = submissionToast.current;
    if (current && !current.succeeded) {
      toast.dismiss(current.id);
      submissionToast.current = null;
    }
  }
  function resetSubmission() {
    setSaved(null);
    delivered.current = null;
    dismissSaveError();
  }
  async function submit(draft: SpotDraft, payment?: PaidFee) {
    if (inFlightRef.current) return;
    const account = getAccount(config);
    if (!account.isConnected || !account.address || !account.connector) {
      if (openConnectModal) { toast.info("Connect your owner wallet, then submit your setup."); openConnectModal(); }
      else toast.error("Connect your owner wallet to submit your setup.");
      return;
    }
    if (draft.feesWallet.toLowerCase() !== account.address.toLowerCase()) {
      toast.error("Your connected wallet changed. Review your Spot fees wallet before submitting.");
      return;
    }
    inFlightRef.current = true;
    dismissSaveError();
    const ownerWallet = account.address;
    const scope = `${JSON.stringify(draft)}:${ownerWallet.toLowerCase()}:${payment?.id ?? draft.paymentId}`;
    const attempt = { id: toast.loading("Sign to submit your Spot setup…", { duration: Infinity, dismissible: false, closeButton: false }), succeeded: false };
    submissionToast.current = attempt;
    try {
      // A storage-only retry in this mounted form must not send the message again.
      const snapshot = delivered.current?.scope === scope ? delivered.current.snapshot : await submission.mutateAsync({ draft, ownerWallet, connectorId: account.connector.uid, payment, toastId: attempt.id });
      if (!mockMode && delivered.current?.scope !== scope) {
        if (payment?.manualCreditId) {
          queryClient.setQueryData<WalletSpotPayments>(["spot-wallet-payments", ownerWallet.toLowerCase()], wallet =>
            wallet?.credit && wallet.credit.id === payment.manualCreditId
              ? { ...wallet, credit: { ...wallet.credit, requestId: payment.id } } : wallet);
        }
        else if (payment?.hash) rememberClaimedSpotFee(queryClient, ownerWallet, spotDraftPartnerId(draft), payment);
        void refreshAfterWorkspaceCreation(queryClient, ownerWallet);
      }
      if (!mounted.current) return;
      delivered.current = { scope, snapshot };
      const live = getAccount(config);
      if (!live.isConnected || live.address?.toLowerCase() !== ownerWallet.toLowerCase()) {
        throw new Error("Your Spot setup was submitted. Reconnect the wallet you used to view its confirmation.");
      }
      setSaved(snapshot);
      if (window.location.pathname !== SETUPS_PATH) {
        const url = new URL(window.location.href);
        url.searchParams.delete("setup");
        window.history.replaceState(window.history.state, "", url);
      }
      attempt.succeeded = true;
      toast.success("Spot setup submitted", { id: attempt.id, duration: 4000, dismissible: true, closeButton: true });
    } catch (cause) {
      if (mounted.current) toast.error(userErrorMessage(cause, "We couldn’t submit your Spot setup. Please try again."),
        { id: attempt.id, duration: 6000, dismissible: true, closeButton: true });
      return cause instanceof SpotIdUnavailable;
    } finally {
      inFlightRef.current = false;
      if (mounted.current) setPhase(null);
    }
  }
  return { saved, phase, submitting: submission.isPending, submit, dismissSaveError, resetSubmission };
}
