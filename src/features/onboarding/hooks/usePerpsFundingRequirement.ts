import { mockMode } from "@/features/onboarding/mock/mode";
import { useCallback, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { depositTargetOptions } from "../deposit-target-query";
import { confirmedPerpsChainId } from "../state/draft";
import type { Hash } from "viem";
import { DepositHashMissingError } from "../perps-deposit-status";
import { useAccount } from "wagmi";
import { useOnboardingStore } from "../store";
import { FUNDING_STEP, WELCOME_STEP } from "../onboarding-steps";
import { clearLegacyDeposit, legacyDeposit } from "../stored-deposit-receipt";
import { usePerpsDeposits } from "./usePerpsDeposits";

export interface DepositCheck {
  paid: boolean;
  confirmedHash?: Hash;
  missingHash: boolean;
  verificationPending: boolean;
  verificationFailed: boolean;
  retrying: boolean;
  retry: () => void;
  requiresDeposit: boolean;
  checking: boolean;
  balanceFetching: boolean;
  invalidDeposit: boolean;
}

export function usePerpsFundingRequirement(busy: boolean) {
  const draft = useOnboardingStore();
  const client = useQueryClient();
  const selectedChainId = !draft.completed && draft.step !== WELCOME_STEP && draft.chainIds.length === 1 ? draft.chainIds[0] : undefined;
  useEffect(() => {
    if (!mockMode && selectedChainId) void client.prefetchQuery(depositTargetOptions(selectedChainId));
  }, [client, selectedChainId]);
  const { address, isConnected } = useAccount();
  const chainId = confirmedPerpsChainId(draft);
  const saved = draft.perpsDeposit;
  const savedHash = chainId && saved?.chainId === chainId && saved.payer.toLowerCase() === address?.toLowerCase() ? saved.hash : undefined;
  const scope = draft.perpsDepositScope ?? draft.partnerName;
  const legacy = !mockMode && chainId && address ? legacyDeposit(chainId, address, scope) : null;
  const status = usePerpsDeposits(chainId, draft.step !== WELCOME_STEP && !draft.completed, savedHash ?? legacy?.hash ?? undefined);
  const funded = isConnected && status.data?.hasDeposited === true;
  const invalidDeposit = !!status.data?.invalidHash;
  const mined = isConnected && !!savedHash && !!saved?.receipt && savedHash !== status.data?.invalidHash;
  const confirmedHash = funded ? status.data?.verifiedHash : mined ? savedHash : undefined;
  const verifying = !confirmedHash && !!status.data?.pendingHash;
  const requiresDeposit = !funded && !mined && !verifying && status.isSuccess && !status.isFetching;
  const checking = !!chainId && isConnected && !mined && status.isLoading;
  useEffect(() => {
    if (!mockMode && funded && chainId && address) clearLegacyDeposit(chainId, address, scope);
  }, [address, chainId, funded, scope]);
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
  const { refetch } = status;
  const retry = useCallback(() => { void refetch({ cancelRefetch: false }); }, [refetch]);
  const depositCheck: DepositCheck = {
    paid: !!confirmedHash || (mockMode && funded),
    confirmedHash,
    missingHash: !confirmedHash && status.error instanceof DepositHashMissingError,
    verificationPending: verifying,
    verificationFailed: !confirmedHash && status.isError && !(status.error instanceof DepositHashMissingError),
    retrying: status.isFetching,
    retry,
    requiresDeposit,
    checking,
    balanceFetching: status.isFetching,
    invalidDeposit,
  };
  return { depositCheck };
}
