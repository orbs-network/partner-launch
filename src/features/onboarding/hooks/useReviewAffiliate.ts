import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount } from "wagmi";
import { isAffiliateIdTaken } from "../affiliate-choice";
import { generateDexId, isGeneratedDexId, validateAffiliateId } from "../affiliate-id";
import { useOnboardingStore } from "../store";
import { FUNDING_STEP, TERMS_STEP, WELCOME_STEP } from "../onboarding-steps";
import { useExistingAffiliate } from "./useExistingAffiliate";
import { confirmedPerpsChainId } from "../state/draft";

export function useReviewAffiliate(paused: boolean) {
  const { address, isConnected } = useAccount();
  const client = useQueryClient();
  const { step, completed, partnerName, affiliateSource, setPartnerName } = useOnboardingStore();
  const confirmedChainId = useOnboardingStore(confirmedPerpsChainId);
  const lookupEnabled = !paused && isConnected && !!address && !!confirmedChainId && step !== WELCOME_STEP && step !== FUNDING_STEP;
  const existing = useExistingAffiliate(step !== WELCOME_STEP && !completed);
  const owned = isConnected && existing.isSuccess ? existing.data : null;
  const selected = partnerName.toUpperCase();
  const generated = isGeneratedDexId(selected);
  const choiceKey = (id: string) => ["perps-review-affiliate", address?.toLowerCase(), confirmedChainId, id];
  useEffect(() => {
    if (!lookupEnabled || !existing.isSuccess || owned || (partnerName && !validateAffiliateId(partnerName))) return;
    const current = useOnboardingStore.getState();
    if (confirmedPerpsChainId(current) !== confirmedChainId || (current.partnerName && !validateAffiliateId(current.partnerName))) return;
    setPartnerName(generateDexId(), "generated", "lookup");
  }, [lookupEnabled, confirmedChainId, existing.isSuccess, owned, partnerName, setPartnerName]);
  const choice = useQuery({
    queryKey: choiceKey(selected),
    enabled: lookupEnabled && existing.isSuccess && !owned && !generated && !!selected && !validateAffiliateId(selected),
    queryFn: async () => {
      return { id: await isAffiliateIdTaken(selected) ? generateDexId() : selected };
    },
    staleTime: 5_000, retry: 1, refetchOnWindowFocus: false,
  });
  const result = owned || (existing.isSuccess && generated ? selected : choice.isSuccess ? choice.data.id : undefined);
  const source = owned ? "wallet" : affiliateSource ?? "generated";
  const networkMissing = isConnected && step === TERMS_STEP && !confirmedChainId;
  const failed = isConnected && (networkMissing || existing.isError || (!owned && !generated && choice.isError));
  const loading = isConnected && !failed && (existing.isFetching || (!owned && existing.isSuccess && (!selected || !!validateAffiliateId(selected) || choice.isFetching)));
  useEffect(() => {
    if (!lookupEnabled || loading || failed || !result) return;
    if (!owned && choice.data && selected !== result) client.setQueryData(["perps-review-affiliate", address?.toLowerCase(), confirmedChainId, result], choice.data);
    const keepStoredId = !validateAffiliateId(partnerName) && result === partnerName.toUpperCase();
    setPartnerName(keepStoredId ? partnerName : result, source, "lookup");
  }, [lookupEnabled, loading, failed, result, source, partnerName, setPartnerName, owned, choice.data, selected, client, address, confirmedChainId]);
  return {
    connected: isConnected,
    ready: step === TERMS_STEP && isConnected && !failed && !loading && !!result && result === partnerName.toUpperCase(),
    loading, failed, networkMissing, resolvedId: result,
    walletHasId: !!owned,
    needsDexId: isConnected && existing.isSuccess && existing.data === null,
    retry: () => existing.isError ? void existing.refetch() : !generated ? void choice.refetch() : undefined,
  };
}
