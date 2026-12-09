import { useEffect, useRef, useState } from "react";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useConfig } from "wagmi";
import type { Address, Hash } from "viem";
import { prepareSpotSetup, spotDraftPartnerId } from "./spot-setup";
import { spotWorkspaceMessage } from "./spot-workspace-signature";
import { getAccount, signMessage } from "wagmi/actions";
import { toast } from "sonner";
import { refreshAfterWorkspaceCreation } from "@/features/pending-requests/wallet-requests-query";
import { useMountedRef } from "@/hooks/useMountedRef";
import { trackSetupSubmission } from "@/lib/telemetry/analytics";
import { spotStoryDetails } from "../story-details";
import { submitSpot } from "./submit-spot";
import type { RefObject } from "react";
import type { SpotDraft, SpotSetupSnapshot } from "./spot-setup";
import { userErrorMessage } from "@/lib/error-message";

interface PaidFee { id: string; token: string; hash: Hash }
export type SpotSubmissionPhase = "signing" | "sending";

export function useSpotSubmission(inFlightRef: RefObject<boolean>) {
  const config = useConfig();
  const queryClient = useQueryClient();
  const { openConnectModal } = useConnectModal();
  const mounted = useMountedRef();
  const delivered = useRef<{ scope: string; snapshot: SpotSetupSnapshot } | null>(null);
  const submissionToast = useRef<{ id: string | number; succeeded: boolean } | null>(null);
  const [saved, setSaved] = useState<SpotSetupSnapshot | null>(null);
  const [phase, setPhase] = useState<SpotSubmissionPhase | null>(null);
  const submission = useMutation({
    networkMode: "always",
    retry: false,
    mutationFn: async ({ draft, ownerWallet, connectorId, payment, toastId }: {
      draft: SpotDraft; ownerWallet: Address; connectorId: string; payment: PaidFee; toastId: string | number;
    }) => {
      const assertCurrent = () => {
        const live = getAccount(config);
        if (!mounted.current || !live.isConnected || live.address?.toLowerCase() !== ownerWallet.toLowerCase() ||
            live.connector?.uid !== connectorId) throw new Error("Reconnect the wallet that paid the Spot fee and try again.");
      };
      assertCurrent();
      const issuedAt = new Date().toISOString();
      // Spot onboarding submits only the connected owner, including for older drafts.
      const details = { ...prepareSpotSetup(draft), ownerWallets: [] };
      const message = spotWorkspaceMessage(details, { payer: ownerWallet, partnerId: spotDraftPartnerId(draft),
        requestId: payment.id, hash: payment.hash, origin: window.location.origin, issuedAt });
      setPhase("signing");
      const signature = await signMessage(config, { account: ownerWallet, message });
      assertCurrent();
      setPhase("sending");
      toast.loading("Submitting your Spot workspace…", { id: toastId, duration: Infinity, dismissible: false, closeButton: false });
      return trackSetupSubmission({ product: "spot", ...spotStoryDetails(draft), walletAddress: ownerWallet },
        () => submitSpot(draft, ownerWallet, { requestId: payment.id, accessToken: payment.token }, { issuedAt, signature }));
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
  async function submit(draft: SpotDraft, payment: PaidFee) {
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
    const scope = `${JSON.stringify(draft)}:${ownerWallet.toLowerCase()}:${payment.id}`;
    const attempt = { id: toast.loading("Sign to create your Spot workspace…", { duration: Infinity, dismissible: false, closeButton: false }), succeeded: false };
    submissionToast.current = attempt;
    try {
      // A storage-only retry in this mounted form must not send the message again.
      const snapshot = delivered.current?.scope === scope ? delivered.current.snapshot : await submission.mutateAsync({ draft, ownerWallet, connectorId: account.connector.uid, payment, toastId: attempt.id });
      if (delivered.current?.scope !== scope) {
        void refreshAfterWorkspaceCreation(queryClient, ownerWallet);
      }
      if (!mounted.current) return;
      delivered.current = { scope, snapshot };
      const live = getAccount(config);
      if (!live.isConnected || live.address?.toLowerCase() !== ownerWallet.toLowerCase()) {
        throw new Error("Your Spot workspace was submitted. Reconnect the wallet you used to view its confirmation.");
      }
      setSaved(snapshot);
      if (window.location.pathname !== "/workspaces") {
        const url = new URL(window.location.href);
        url.searchParams.delete("setup");
        window.history.replaceState(window.history.state, "", url);
      }
      attempt.succeeded = true;
      toast.success("Spot workspace submitted", { id: attempt.id, duration: 4000, dismissible: true, closeButton: true });
    } catch (cause) {
      if (mounted.current) toast.error(userErrorMessage(cause, "We couldn’t submit your Spot setup. Please try again."),
        { id: attempt.id, duration: 6000, dismissible: true, closeButton: true });
    } finally {
      inFlightRef.current = false;
      if (mounted.current) setPhase(null);
    }
  }
  return { saved, phase, submitting: submission.isPending, submit, dismissSaveError, resetSubmission };
}
