import { useEffect } from "react";
import { confirmedPerpsChainId } from "../state/draft";
import { useQueryClient } from "@tanstack/react-query";
import { useAccount } from "wagmi";
import { getStorageAvailable, useOnboardingStore } from "../store";
import { FUNDING_STEP, TERMS_STEP } from "../onboarding-steps";
import { canUseExistingPerpsBalance, hasDepositRecovery, hasExactDepositRecovery } from "../perps-deposit";
import { perpsAccountBalanceOptions, usePerpsAccountBalance } from "./usePerpsAccountBalance";

export interface DepositCheck {
  fetching: boolean;
  needsRetry: boolean;
  canRecover: boolean;
  retry: () => void;
}

export function usePerpsFundingRequirement(busy: boolean) {
  const draft = useOnboardingStore();
  const { address, isConnected } = useAccount();
  const chainId = confirmedPerpsChainId(draft);
  const balance = usePerpsAccountBalance(chainId, !draft.completed);
  const client = useQueryClient();
  const saved = draft.perpsDeposit;
  let confirmed = false;
  let canRecover = false;
  let funded = false;
  try {
    if (chainId && isConnected && address) {
      confirmed = saved?.chainId === chainId && saved.payer.toLowerCase() === address.toLowerCase() &&
        !!draft.perpsDepositScope && hasExactDepositRecovery(chainId, address, draft.perpsDepositScope, saved.hash);
      const scope = draft.perpsDepositScope ?? draft.partnerName;
      canRecover = !!scope && hasDepositRecovery(chainId, address, scope);
      funded = !balance.isError && balance.data === true && canUseExistingPerpsBalance(draft, chainId, address) && getStorageAvailable();
    }
  } catch { /* Leave Deposit available to recover an interrupted payment. */ }
  const checking = !confirmed && !canRecover && balance.data === undefined && balance.isFetching;
  useEffect(() => {
    const current = useOnboardingStore.getState();
    if (busy || checking || current.completed || !chainId || !address || !isConnected || current !== draft) return;
    const skip = current.perpsBalanceSkip;
    if (funded && (skip?.chainId !== chainId || skip.payer.toLowerCase() !== address.toLowerCase())) {
      current.setPerpsBalanceSkip({ chainId, payer: address });
    } else if (!funded && skip) {
      current.setPerpsBalanceSkip(undefined);
    }
    if (current.step === FUNDING_STEP && (confirmed || (funded && getStorageAvailable()))) current.setStep(TERMS_STEP);
    if (current.step === TERMS_STEP && !confirmed && !funded)
      current.setStep(FUNDING_STEP);
  }, [address, busy, chainId, checking, confirmed, draft, funded, isConnected]);
  // A previous deposit qualifies even after a withdrawal. Recover outstanding transactions separately.
  function nextFundingStep(): number | Promise<number> {
    if (confirmed) return TERMS_STEP;
    if (!chainId || !isConnected || !address) return FUNDING_STEP;
    if (!canUseExistingPerpsBalance(draft, chainId, address)) return FUNDING_STEP;
    const destination = (eligible: boolean) =>
      eligible && canUseExistingPerpsBalance(draft, chainId, address) && getStorageAvailable() ? TERMS_STEP : FUNDING_STEP;
    const options = perpsAccountBalanceOptions(chainId, address);
    return client.fetchQuery(options).then(destination);
  }
  const depositCheck: DepositCheck = {
    fetching: !canRecover && balance.isFetching,
    needsRetry: !canRecover && balance.isError,
    canRecover,
    retry: () => { void balance.refetch(); },
  };
  return { skip: confirmed || funded, checking, confirmed, depositCheck, nextFundingStep };
}
