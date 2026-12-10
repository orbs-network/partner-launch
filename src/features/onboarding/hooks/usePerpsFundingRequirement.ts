import { mockMode } from "@/features/onboarding/mock/mode";
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { depositTargetOptions } from "../deposit-target-query";
import { selectablePerpsChainId } from "@/config/supported-chains";
import { confirmedPerpsChainId } from "../state/draft";
import type { Hash } from "viem";
import { useAccount } from "wagmi";
import { useOnboardingStore } from "../store";
import { FUNDING_STEP, WELCOME_STEP } from "../onboarding-steps";
import { clearLegacyDeposit } from "../stored-deposit-receipt";
import { usePerpsDeposits } from "./usePerpsDeposits";

export interface DepositCheck {
  paid: boolean;
  manualCreditId?: string;
  confirmedHash?: Hash;
  canDeposit: boolean;
  checking: boolean;
  balanceFetching: boolean;
  invalidDeposit: boolean;
}

export function usePerpsFundingRequirement(busy: boolean) {
  const draft = useOnboardingStore();
  const client = useQueryClient();
  const selectedChainId = !draft.completed && draft.step !== WELCOME_STEP ? selectablePerpsChainId(draft.chainIds) : undefined;
  useEffect(() => {
    if (!mockMode && selectedChainId) void client.prefetchQuery(depositTargetOptions(selectedChainId));
  }, [client, selectedChainId]);
  const { address, isConnected } = useAccount();
  const chainId = confirmedPerpsChainId(draft);
  const scope = draft.perpsDepositScope ?? draft.partnerName;
  const status = usePerpsDeposits(chainId, draft.step !== WELCOME_STEP && !draft.completed);
  const funded = isConnected && status.data?.hasDeposited === true;
  const invalidDeposit = !!status.data?.invalidHash;
  const confirmedHash = funded ? status.data?.verifiedHash : undefined;
  const manualCreditId = isConnected && !confirmedHash ? status.data?.manualCreditId : undefined;
  const canDeposit = !manualCreditId && !funded && !status.isPending && !status.isFetching;
  const checking = !!chainId && isConnected && status.isLoading;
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
  const depositCheck: DepositCheck = {
    manualCreditId,
    paid: !!manualCreditId || !!confirmedHash || (mockMode && funded),
    confirmedHash,
    canDeposit,
    checking,
    balanceFetching: status.isFetching,
    invalidDeposit,
  };
  return { depositCheck };
}
