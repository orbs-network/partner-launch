import { useEffect, useId, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useConfig } from "wagmi";
import { getAccount } from "wagmi/actions";
import { toast } from "sonner";
import { useMountedRef } from "@/hooks/useMountedRef";
import { getStorageAvailable, useOnboardingStore } from "../store";
import { depositToTradingAccount, hasDepositRecovery, canUseExistingPerpsBalance } from "../perps-deposit";
import { perpsAccountBalanceOptions } from "./usePerpsAccountBalance";
import { depositPreflightOptions } from "./useDepositPreflight";
import { useDepositProgress } from "./useDepositProgress";
import { useStepBusy } from "./useStepBusy";
import { fundingError } from "../funding";

export function usePerpsDepositStep(onBusyChange: (busy: boolean) => void, onComplete: () => void) {
  const config = useConfig(); const client = useQueryClient(); const mounted = useMountedRef();
  const [busy, setBusy] = useState(false); const [phase, setPhase] = useState("");
  const inFlight = useRef(false); const id = `perps-deposit-${useId()}`;
  const progress = useDepositProgress(() => id);
  useStepBusy(busy, onBusyChange);
  useEffect(() => () => { toast.dismiss(id); }, [id]);
  async function deposit() {
    if (inFlight.current) return;
    const account = getAccount(config); const draft = useOnboardingStore.getState();
    if (!account.isConnected || !account.address || draft.chainIds.length !== 1) return;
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
    inFlight.current = true; setBusy(true); setPhase("Checking deposit…");
    progress.start({ step: "checking", approvalRequired: false });
    try {
      const hash = await depositToTradingAccount({ config, chainId, payer: address, scope, assertCurrent,
        getPreflight: () => client.fetchQuery({ ...depositPreflightOptions(config, chainId, address), staleTime: 0 }),
        onProgress: value => { if (mounted.current) progress.setProgress(value); }, setPhase: value => { if (mounted.current) setPhase(value); } });
      assertCurrent();
      useOnboardingStore.getState().setPerpsDeposit({ hash, payer: address, chainId });
      if (!getStorageAvailable()) throw new Error("The deposit was confirmed, but progress could not be saved. Restore browser storage and retry to recover it.");
      progress.setProgress(null); toast.dismiss(id); onComplete();
    } catch (error) {
      if (mounted.current) { progress.setProgress(null); toast.error(fundingError(error), { id }); }
    } finally { inFlight.current = false; if (mounted.current) { setBusy(false); setPhase(""); } }
  }
  async function skip() {
    if (inFlight.current) return;
    const account = getAccount(config), draft = useOnboardingStore.getState();
    if (!account.isConnected || !account.address || draft.chainIds.length !== 1) return;
    const address = account.address, chainId = draft.chainIds[0], revision = draft.revision;
    inFlight.current = true; setBusy(true); setPhase("Checking your Perps balance…");
    try {
      if (!canUseExistingPerpsBalance(draft, chainId, address)) throw new Error("A deposit needs to be recovered. Return to the deposit action to check it.");
      const funded = await client.fetchQuery({ ...perpsAccountBalanceOptions(chainId, address), staleTime: 0 });
      const current = useOnboardingStore.getState(), wallet = getAccount(config);
      if (!mounted.current || current.revision !== revision || current.chainIds.length !== 1 || current.chainIds[0] !== chainId || !wallet.isConnected || wallet.address?.toLowerCase() !== address.toLowerCase() || wallet.connector?.uid !== account.connector?.uid) throw new Error("Your wallet or setup changed. Reconnect and try again.");
      if (!funded) throw new Error("Your Perps balance is below the required amount. Deposit to continue.");
      if (!getStorageAvailable()) throw new Error("Browser storage is unavailable. Enable it and try again.");
      current.setPerpsBalanceSkip({ payer: address, chainId });
      if (!getStorageAvailable()) throw new Error("Browser storage is unavailable. Enable it and try again.");
      onComplete();
    } catch (error) { if (mounted.current) toast.error(fundingError(error)); }
    finally { inFlight.current = false; if (mounted.current) { setBusy(false); setPhase(""); } }
  }
  return { busy, phase, deposit, skip, progress };
}
