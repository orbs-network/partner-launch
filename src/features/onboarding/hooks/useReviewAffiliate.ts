import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount, useConfig } from "wagmi";
import { getAccount } from "wagmi/actions";
import { isAffiliateIdTaken, resolveAffiliateChoice } from "../affiliate-choice";
import { affiliateIdBase, isAffiliateIdForName, validateAffiliateId } from "../affiliate-id";
import { useOnboardingStore } from "../store";
import { TERMS_STEP } from "../onboarding-steps";
import { useExistingAffiliate } from "./useExistingAffiliate";

export function useReviewAffiliate(paused: boolean) {
  const { address, isConnected } = useAccount();
  const client = useQueryClient();
  const config = useConfig();
  const existing = useExistingAffiliate();
  const { step, displayName, partnerName, affiliateSource, chainId, setPartnerName } = useOnboardingStore();
  // IDs in drafts saved before source tracking were selected by the user.
  const custom = affiliateSource === "generated" || affiliateSource === "wallet" ? "" : partnerName;
  const base = affiliateIdBase(displayName);
  // Keep an available suffixed code from a draft created before exact-code checks.
  const generated = step === TERMS_STEP && base && affiliateSource === "generated" && partnerName !== base && isAffiliateIdForName(displayName, partnerName)
    ? partnerName.toUpperCase() : base;
  const owned = isConnected && existing.isSuccess ? existing.data : null;
  const selected = (custom || generated).toUpperCase();
  const choiceKey = (id: string) => ["perps-review-affiliate", address, chainId, displayName, id];
  const choice = useQuery({
    queryKey: choiceKey(selected),
    enabled: step === TERMS_STEP && isConnected && existing.isSuccess && !owned && (!custom || !validateAffiliateId(custom)),
    queryFn: ({ signal }) => resolveAffiliateChoice(selected, signal),
    staleTime: 5_000, retry: false, refetchOnWindowFocus: false,
  });
  const result = owned || (choice.isSuccess ? choice.data.id : undefined);
  const source = owned ? "wallet" : custom ? "custom" : "generated";
  const loading = isConnected && (existing.isPending || existing.isFetching || (!owned && choice.isFetching));
  const failed = isConnected && (existing.isError || (!owned && choice.isError));
  useEffect(() => {
    if (paused || step !== TERMS_STEP || !isConnected || loading || failed || !result) return;
    if (!owned && choice.data && selected !== result) {
      client.setQueryData(["perps-review-affiliate", address, chainId, displayName, result], choice.data);
    }
    // Retain the exact stored value for existing signatures when only the casing differs.
    const keepStoredId = !validateAffiliateId(partnerName) && result === partnerName.toUpperCase();
    setPartnerName(keepStoredId ? partnerName : result, source, "lookup");
  }, [paused, step, isConnected, loading, failed, result, source, partnerName, setPartnerName, owned, choice.data, selected, client, address, chainId, displayName]);
  const exactId = useMutation({
    mutationFn: ({ id, signal }: { id: string; signal: AbortSignal }) => isAffiliateIdTaken(id, signal),
    networkMode: "always",
    retry: false,
  });
  async function checkEdit(id: string, signal: AbortSignal) {
    const revision = useOnboardingStore.getState().revision;
    const taken = await exactId.mutateAsync({ id, signal });
    const current = useOnboardingStore.getState();
    if (signal.aborted || current.step !== TERMS_STEP || current.revision !== revision ||
        current.chainId !== chainId || getAccount(config).address !== address) {
      return "Your wallet or setup changed. Check the Affiliate ID again.";
    }
    if (taken) return `${id} is taken. Use a different Affiliate ID.`;
    client.setQueryData(choiceKey(id), { id });
  }
  return {
    checkEdit,
    editorScope: JSON.stringify([address, chainId]),
    connected: isConnected,
    ready: step === TERMS_STEP && isConnected && !failed && !loading && !!result && result === partnerName.toUpperCase(),
    loading, failed, resolvedId: result,
    walletHasId: !!owned,
    editable: isConnected && existing.isSuccess && !owned,
    retry: () => existing.isError ? void existing.refetch() : void choice.refetch(),
  };
}
