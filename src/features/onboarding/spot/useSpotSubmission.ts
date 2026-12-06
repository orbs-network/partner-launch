import { useEffect, useRef, useState } from "react";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useConfig } from "wagmi";
import { getAccount } from "wagmi/actions";
import { toast } from "sonner";
import { walletRequestsOptions } from "@/features/pending-requests/wallet-requests-query";
import { useMountedRef } from "@/hooks/useMountedRef";
import { trackSetupSubmission } from "@/lib/telemetry/analytics";
import { spotStoryDetails } from "../story-details";
import { SpotAppIdTakenError, submitSpot } from "./submit-spot";
import type { Dispatch, RefObject, SetStateAction } from "react";
import type { SpotDraft, SpotSetupSnapshot } from "./spot-setup";

type AppIdCheck = { name: string; kind: "taken" | "unavailable" } | null;

export function useSpotSubmission(
  inFlightRef: RefObject<boolean>,
  setDraft: Dispatch<SetStateAction<SpotDraft>>,
  setTried: Dispatch<SetStateAction<boolean>>,
  setReturnToReview: Dispatch<SetStateAction<boolean>>,
  setAppIdCheck: Dispatch<SetStateAction<AppIdCheck>>,
) {
  const config = useConfig();
  const queryClient = useQueryClient();
  const { openConnectModal } = useConnectModal();
  const mounted = useMountedRef();
  const delivered = useRef<{ scope: string; snapshot: SpotSetupSnapshot } | null>(null);
  const submissionToast = useRef<{ id: string | number; succeeded: boolean } | null>(null);
  const [saved, setSaved] = useState<SpotSetupSnapshot | null>(null);
  const submission = useMutation({
    networkMode: "always",
    retry: false,
    mutationFn: ({ draft, ownerWallet, attempt }: { draft: SpotDraft; ownerWallet: string; attempt: { requestId: string; accessToken: string } }) =>
      trackSetupSubmission({ product: "spot", ...spotStoryDetails(draft), walletAddress: ownerWallet },
        () => submitSpot(draft, ownerWallet, attempt)),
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
  async function submit(draft: SpotDraft, payment: { id: string; token: string }) {
    const account = getAccount(config);
    if (!account.isConnected || !account.address) {
      if (openConnectModal) { toast.info("Connect your owner wallet, then submit your setup."); openConnectModal(); }
      else toast.error("Connect your owner wallet to submit your setup.");
      return;
    }
    inFlightRef.current = true;
    dismissSaveError();
    const ownerWallet = account.address;
    const scope = `${JSON.stringify(draft)}:${ownerWallet.toLowerCase()}:${payment.id}`;
    const attempt = { id: toast.loading("Submitting your Spot workspace…", { duration: Infinity, dismissible: false, closeButton: false }), succeeded: false };
    submissionToast.current = attempt;
    try {
      // A storage-only retry in this mounted form must not send the message again.
      const snapshot = delivered.current?.scope === scope ? delivered.current.snapshot : await submission.mutateAsync({ draft, ownerWallet, attempt: { requestId: payment.id, accessToken: payment.token } });
      void queryClient.invalidateQueries({ queryKey: walletRequestsOptions(ownerWallet).queryKey });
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
      if (mounted.current && cause instanceof SpotAppIdTakenError) {
        toast.dismiss(attempt.id);
        submissionToast.current = null;
        setAppIdCheck({ name: draft.appName, kind: "taken" });
        setTried(true);
        setReturnToReview(true);
        setDraft(current => ({ ...current, step: "app" }));
        requestAnimationFrame(() => document.getElementById("spot-app")?.focus());
      } else if (mounted.current) toast.error(cause instanceof Error ? cause.message : "We couldn’t submit your Spot setup. Please try again.",
        { id: attempt.id, duration: 6000, dismissible: true, closeButton: true });
    } finally {
      inFlightRef.current = false;
    }
  }
  return { saved, submitting: submission.isPending, submit, dismissSaveError, resetSubmission };
}
