import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useConfig } from "wagmi";
import { getAccount } from "wagmi/actions";
import { walletRequestsOptions } from "@/features/pending-requests/wallet-requests-query";
import { useMountedRef } from "@/hooks/useMountedRef";
import { existingAffiliateOptions } from "../existing-affiliate-query";
import { blocksPerpsWorkspace } from "../perps-referral-policy";
import { INTEGRATION_CHOICE_STEP } from "../onboarding-steps";
import { useOnboardingStore } from "../store";
import { userErrorMessage } from "@/lib/error-message";

export function useNextStepData(onError: (message: string) => void) {
  const client = useQueryClient();
  const config = useConfig();
  const mounted = useMountedRef();
  const inFlight = useRef(false);
  const [waiting, setWaiting] = useState(false);

  async function advance(target: number, commit: (step: number) => void) {
    if (inFlight.current) return;
    const source = useOnboardingStore.getState();
    const address = getAccount(config).address;
    function current() {
      const draft = useOnboardingStore.getState();
      return mounted.current && draft.step === source.step && draft.revision === source.revision &&
        draft.integrationMode === source.integrationMode && getAccount(config).address === address;
    }
    if (source.step !== INTEGRATION_CHOICE_STEP || !address) {
      commit(target);
      return;
    }
    inFlight.current = true;
    setWaiting(true);
    try {
      const [workspaces, referral] = await Promise.all([
        client.fetchQuery(walletRequestsOptions(address)),
        client.fetchQuery(existingAffiliateOptions(address)),
      ]);
      if (current() && !workspaces.perpsIds.length && !blocksPerpsWorkspace(referral, window.location.search)) commit(target);
    } catch (error) {
      if (current()) onError(userErrorMessage(error, "Couldn’t load the next step. Try again."));
    } finally {
      inFlight.current = false;
      if (mounted.current) setWaiting(false);
    }
  }
  return { waiting, advance };
}
