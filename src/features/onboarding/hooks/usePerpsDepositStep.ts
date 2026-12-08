import { useEffect, useId, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAccount, useConfig } from "wagmi";
import { getAccount } from "wagmi/actions";
import { toast } from "sonner";
import { useMountedRef } from "@/hooks/useMountedRef";
import { getStorageAvailable, useOnboardingStore } from "../store";
import { depositToTradingAccount } from "../perps-deposit";
import { existingReferralMessage, hasNonSubpartnerReferral } from "../affiliate-id";
import { existingAffiliateOptions } from "../existing-affiliate-query";
import { depositPreflightOptions } from "./useDepositPreflight";
import { perpsDepositStatusOptions } from "./usePerpsDeposits";
import { useDepositProgress } from "./useDepositProgress";
import { useStepBusy } from "./useStepBusy";
import { getStepError } from "../validation";
import { FUNDING_STEP, TERMS_STEP } from "../onboarding-steps";
import { fundingError } from "../funding";
import { showDepositReceipt } from "../deposit-receipt-toast";

export function usePerpsDepositStep(onBusyChange: (busy: boolean) => void) {
  const config = useConfig(); const client = useQueryClient(); const mounted = useMountedRef();
  const selectedChain = useOnboardingStore(state => state.chainIds[0]);
  const wallet = useAccount();
  const transaction = useMutation({ mutationKey: ["perps-deposit", selectedChain, wallet.address?.toLowerCase()], mutationFn: depositToTradingAccount, retry: false, networkMode: "always", gcTime: 0 });
  const busy = transaction.isPending;
  const [phase, setPhase] = useState("");
  const inFlight = useRef(false); const id = `perps-deposit-${useId()}`;
  const progress = useDepositProgress(() => id);
  useStepBusy(busy, onBusyChange);
  useEffect(() => () => { if (inFlight.current) toast.dismiss(id); }, [id]);
  async function deposit() {
    if (inFlight.current) return;
    const account = getAccount(config); const draft = useOnboardingStore.getState();
    if (!account.isConnected || !account.address || draft.chainIds.length !== 1) return;
    if (draft.step !== FUNDING_STEP || getStepError(TERMS_STEP, draft) || draft.revenueWallet.toLowerCase() !== account.address.toLowerCase()) {
      draft.setStep(TERMS_STEP);
      return;
    }
    const address = account.address, chainId = draft.chainIds[0], revision = draft.revision;
    const saved = draft.perpsDeposit;
    const savedHash = saved?.chainId === chainId && saved.payer.toLowerCase() === address.toLowerCase() ? saved.hash : undefined;
    useOnboardingStore.getState().setPerpsBalanceSkip(undefined);
    if (!getStorageAvailable()) { toast.error("Browser storage is unavailable. Enable it before depositing."); return; }
    const assertCurrent = () => {
      const current = useOnboardingStore.getState(), wallet = getAccount(config);
      if (!mounted.current || current.revision !== revision || current.chainIds.length !== 1 || current.chainIds[0] !== chainId || !wallet.isConnected || wallet.address?.toLowerCase() !== address.toLowerCase() || wallet.connector?.uid !== account.connector?.uid) throw new Error("Your wallet or setup changed. Reconnect and try again.");
    };
    inFlight.current = true; setPhase("Checking deposit…");
    progress.start({ step: "checking", approvalRequired: false });
    try {
      const receipt = await transaction.mutateAsync({ config, chainId, payer: address, savedHash, assertCurrent,
        getPreflight: async () => {
          const [referral, preflight] = await Promise.all([
            client.fetchQuery(existingAffiliateOptions(address)),
            client.fetchQuery({ ...depositPreflightOptions(config, chainId, address), staleTime: 0 }),
          ]);
          if (hasNonSubpartnerReferral(referral)) throw new Error(existingReferralMessage);
          return preflight;
        },
        onProgress: value => { if (mounted.current) progress.setProgress(value); }, setPhase: value => { if (mounted.current) setPhase(value); } });
      assertCurrent();
      useOnboardingStore.getState().setPerpsDeposit({ hash: receipt.transactionHash, payer: address, chainId, receipt });
      progress.setProgress(null);
      showDepositReceipt(chainId, receipt.transactionHash, receipt.amountUsdc);
    } catch (error) {
      if (mounted.current) { progress.setProgress(null); toast.error(fundingError(error), { id, duration: 6000, dismissible: true, closeButton: true, action: undefined }); }
    } finally {
      void client.invalidateQueries({ queryKey: perpsDepositStatusOptions(chainId, address).queryKey.slice(0, 3) }, { cancelRefetch: false });
      inFlight.current = false;
      if (mounted.current) setPhase("");
    }
  }
  return { busy, phase, deposit, progress };
}
