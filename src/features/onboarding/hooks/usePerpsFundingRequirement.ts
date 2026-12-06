import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { confirmedPerpsChainId } from "../state/draft";
import { useAccount } from "wagmi";
import { getStorageAvailable, useOnboardingStore } from "../store";
import { FUNDING_STEP, WELCOME_STEP } from "../onboarding-steps";
import { depositTargetOptions, hasDepositRecovery, recoveryTransactionHash } from "../perps-deposit";
import { usePerpsAccountBalance } from "./usePerpsAccountBalance";

export interface DepositCheck {
  met: boolean;
  hasDeposited: boolean;
  requiresDeposit: boolean;
  checking: boolean;
  balanceFetching: boolean;
  canRecover: boolean;
}

export function usePerpsFundingRequirement(busy: boolean) {
  const draft = useOnboardingStore();
  const { address, isConnected } = useAccount();
  const chainId = confirmedPerpsChainId(draft);
  const selectedChainId = draft.chainIds.length === 1 ? draft.chainIds[0] : undefined;
  useQuery({ ...depositTargetOptions(selectedChainId ?? 0), enabled: !!selectedChainId && draft.step !== WELCOME_STEP && !draft.completed });
  const saved = draft.perpsDeposit;
  const savedHash = chainId && saved?.chainId === chainId && saved.payer.toLowerCase() === address?.toLowerCase() ? saved.hash : undefined;
  const scope = draft.perpsDepositScope ?? draft.partnerName;
  let recoveryHash;
  try {
    if (!savedHash && chainId && address && scope) recoveryHash = recoveryTransactionHash(chainId, address, scope);
  } catch { /* The database lookup still works without local recovery data. */ }
  const hash = savedHash ?? recoveryHash;
  const { balance, recording, recordingFailed } = usePerpsAccountBalance(chainId, draft.step !== WELCOME_STEP && !draft.completed, hash);
  let canRecover = false;
  const confirmed = !!chainId && !!address && isConnected && balance.isSuccess && balance.data.hasDeposited;
  const funded = confirmed && getStorageAvailable();
  let requiresDeposit = false;
  try {
    if (chainId && isConnected && address && !confirmed) {
      canRecover = (!hash || (!!recoveryHash && recordingFailed)) && !!scope && hasDepositRecovery(chainId, address, scope);
      requiresDeposit = !hash && !canRecover && balance.isSuccess && !balance.isFetching;
    }
  } catch { /* Recovery storage is unavailable. */ }
  const checking = !!chainId && isConnected && !canRecover && (balance.isFetching || balance.isError || recording);
  useEffect(() => {
    const current = useOnboardingStore.getState();
    if (busy || checking || current.step !== FUNDING_STEP || current.completed || !chainId || !address || !isConnected || current !== draft) return;
    const skip = current.perpsBalanceSkip;
    if (funded && (skip?.chainId !== chainId || skip.payer.toLowerCase() !== address.toLowerCase())) {
      current.setPerpsBalanceSkip({ chainId, payer: address });
    } else if (!funded && skip) {
      current.setPerpsBalanceSkip(undefined);
    }
  }, [address, busy, chainId, checking, draft, funded, isConnected]);
  const depositCheck: DepositCheck = {
    met: confirmed,
    hasDeposited: confirmed,
    requiresDeposit,
    checking,
    balanceFetching: balance.isFetching,
    canRecover,
  };
  return { depositCheck };
}
