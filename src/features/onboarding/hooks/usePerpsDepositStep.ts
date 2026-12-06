import { useEffect, useId, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useConfig } from "wagmi";
import { getAccount } from "wagmi/actions";
import { toast } from "sonner";
import { useMountedRef } from "@/hooks/useMountedRef";
import { getStorageAvailable, useOnboardingStore } from "../store";
import { depositToTradingAccount, hasDepositRecovery } from "../perps-deposit";
import { depositPreflightOptions } from "./useDepositPreflight";
import { perpsAccountBalanceOptions } from "./usePerpsAccountBalance";
import { useDepositProgress } from "./useDepositProgress";
import { useStepBusy } from "./useStepBusy";
import { getStepError } from "../validation";
import { FUNDING_STEP, TERMS_STEP } from "../onboarding-steps";
import { fundingError } from "../funding";
import { rememberDepositReceipt } from "../stored-deposit-receipt";

export function usePerpsDepositStep(onBusyChange: (busy: boolean) => void) {
  const config = useConfig(); const client = useQueryClient(); const mounted = useMountedRef();
  const transaction = useMutation({ mutationFn: depositToTradingAccount, retry: false, networkMode: "always", gcTime: 0 });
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
    // Keep old pending transaction keys recoverable; new drafts use an independent identity.
    let scope: string;
    try { scope = draft.perpsDepositScope ?? (draft.partnerName && hasDepositRecovery(chainId, address, draft.partnerName) ? draft.partnerName : crypto.randomUUID()); }
    catch (error) { toast.error(fundingError(error)); return; }
    useOnboardingStore.getState().setPerpsBalanceSkip(undefined);
    useOnboardingStore.getState().setPerpsDepositScope(scope);
    if (!getStorageAvailable()) { toast.error("Browser storage is unavailable. Enable it before depositing."); return; }
    const assertCurrent = () => {
      const current = useOnboardingStore.getState(), wallet = getAccount(config);
      if (!mounted.current || current.revision !== revision || current.perpsDepositScope !== scope || current.chainIds.length !== 1 || current.chainIds[0] !== chainId || !wallet.isConnected || wallet.address?.toLowerCase() !== address.toLowerCase() || wallet.connector?.uid !== account.connector?.uid) throw new Error("Your wallet or setup changed. Reconnect and try again.");
    };
    inFlight.current = true; setPhase("Checking deposit…");
    progress.start({ step: "checking", approvalRequired: false });
    try {
      const receipt = await transaction.mutateAsync({ queryClient: client, config, chainId, payer: address, scope, assertCurrent,
        getPreflight: async () => {
          const funding = await client.fetchQuery({ ...perpsAccountBalanceOptions(chainId, address), staleTime: 0 });
          assertCurrent();
          if (funding.hasDeposited) throw new Error("Your trading account is funded. Continue to create your workspace.");
          return client.fetchQuery({ ...depositPreflightOptions(config, chainId, address), staleTime: 0 });
        },
        onProgress: value => { if (mounted.current) progress.setProgress(value); }, setPhase: value => { if (mounted.current) setPhase(value); } });
      assertCurrent();
      useOnboardingStore.getState().setPerpsDeposit({ hash: receipt.transactionHash, payer: address, chainId, receipt });
      rememberDepositReceipt(receipt);
      if (!getStorageAvailable()) throw new Error("The deposit was confirmed, but progress could not be saved. Restore browser storage and retry to recover it.");
      progress.setProgress(null);
    } catch (error) {
      if (mounted.current) { progress.setProgress(null); toast.error(fundingError(error), { id, duration: 6000, dismissible: true, closeButton: true, action: undefined }); }
    } finally { inFlight.current = false; if (mounted.current) setPhase(""); }
  }
  return { busy, phase, deposit, progress };
}
