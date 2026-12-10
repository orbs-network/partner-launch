import { mockMode } from "@/features/onboarding/mock/mode";
import { signMockAction } from "../mock/sign-action";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAccount, useConfig } from "wagmi";
import { getAccount } from "wagmi/actions";
import { toast } from "sonner";
import { useMountedRef } from "@/hooks/useMountedRef";
import { getStorageAvailable, useOnboardingStore } from "../store";
import { confirmedPerpsChainId } from "../state/draft";
import { depositToTradingAccount, fetchDepositPreflight } from "../perps-deposit";
import { existingReferralMessage } from "../affiliate-id";
import { blocksPerpsWorkspace } from "../perps-referral-policy";
import { existingAffiliateOptions } from "../existing-affiliate-query";
import { perpsDepositStatusOptions } from "./usePerpsDeposits";
import { useDepositProgress } from "./useDepositProgress";
import { useStepBusy } from "./useStepBusy";
import { getStepError } from "../validation";
import { FUNDING_STEP, TERMS_STEP } from "../onboarding-steps";
import { fundingError } from "../funding";
import { perpsStoryDetails } from "../story-details";
import { showDepositReceipt } from "../deposit-receipt-toast";

export function usePerpsDepositStep(onBusyChange: (busy: boolean) => void) {
  const config = useConfig(); const client = useQueryClient(); const mounted = useMountedRef();
  const selectedChain = useOnboardingStore(state => state.chainIds[0]);
  const wallet = useAccount();
  const transaction = useMutation({ mutationKey: ["perps-deposit", selectedChain, wallet.address?.toLowerCase()], mutationFn: depositToTradingAccount, retry: false, networkMode: "always", gcTime: 0 });
  const [mockSigning, setMockSigning] = useState(false);
  const busy = transaction.isPending || mockSigning;
  const [phase, setPhase] = useState("");
  const inFlight = useRef(false);
  const attemptId = useRef<string | undefined>(undefined);
  const progress = useDepositProgress(() => attemptId.current);
  useStepBusy(busy, onBusyChange);
  useEffect(() => () => { if (inFlight.current && attemptId.current) toast.dismiss(attemptId.current); }, []);
  async function deposit() {
    if (inFlight.current) return;
    const account = getAccount(config); const draft = useOnboardingStore.getState();
    const chainId = confirmedPerpsChainId(draft);
    if (!account.isConnected || !account.address || chainId === undefined) return;
    if (draft.step !== FUNDING_STEP || getStepError(TERMS_STEP, draft) || draft.revenueWallet.toLowerCase() !== account.address.toLowerCase()) {
      draft.setStep(TERMS_STEP);
      return;
    }
    const address = account.address, revision = draft.revision;
    const saved = draft.perpsDeposit;
    const savedHash = saved?.chainId === chainId && saved.payer.toLowerCase() === address.toLowerCase() ? saved.hash : undefined;
    useOnboardingStore.getState().setPerpsBalanceSkip(undefined);
    if (!getStorageAvailable()) { toast.error("Browser storage is unavailable. Enable it before depositing."); return; }
    const assertCurrent = () => {
      const current = useOnboardingStore.getState(), wallet = getAccount(config);
      if (!mounted.current || current.revision !== revision || current.chainIds.length !== 1 || current.chainIds[0] !== chainId || !wallet.isConnected || wallet.address?.toLowerCase() !== address.toLowerCase() || wallet.connector?.uid !== account.connector?.uid) throw new Error("Your wallet or setup changed. Reconnect and try again.");
    };
    const id = `perps-deposit-${crypto.randomUUID()}`;
    attemptId.current = id;
    inFlight.current = true; setPhase("Checking deposit…");
    progress.start({ step: "checking", approvalRequired: false });
    try {
      if (mockMode) {
        setMockSigning(true);
        progress.setProgress({ step: "deposit-sign", approvalRequired: false });
        await signMockAction(config, address, "perps", "Deposit", draft.partnerName, chainId);
        assertCurrent();
        client.setQueryData(perpsDepositStatusOptions(chainId, address).queryKey, { hasDeposited: true });
        progress.setProgress(null);
        return;
      }
      const receipt = await transaction.mutateAsync({ config, chainId, payer: address, savedHash, assertCurrent, setupDetails: perpsStoryDetails(draft),
        getPreflight: async () => {
          const [referral, preflight] = await Promise.all([
            client.fetchQuery(existingAffiliateOptions(address)),
            fetchDepositPreflight(client, config, chainId, address, "payment"),
          ]);
          if (blocksPerpsWorkspace(referral, window.location.search)) throw new Error(existingReferralMessage);
          return preflight;
        },
        onProgress: value => { if (mounted.current) progress.setProgress(value); }, setPhase: value => { if (mounted.current) setPhase(value); } });
      assertCurrent();
      useOnboardingStore.getState().setPerpsDeposit({ hash: receipt.transactionHash, payer: address, chainId, receipt });
      progress.setProgress(null);
      showDepositReceipt(chainId, receipt.transactionHash, receipt.amountUsdc, id);
    } catch (error) {
      if (mounted.current) { progress.setProgress(null); toast.error(fundingError(error), { id, duration: 6000, dismissible: true, closeButton: true, action: undefined }); }
    } finally {
      if (mockMode && mounted.current) setMockSigning(false);
      if (!mockMode) void client.invalidateQueries({ queryKey: perpsDepositStatusOptions(chainId, address).queryKey.slice(0, 3) }, { cancelRefetch: false });
      inFlight.current = false;
      if (mounted.current) setPhase("");
    }
  }
  return { busy, phase, deposit, progress };
}
