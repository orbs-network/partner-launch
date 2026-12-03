import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useConfig } from "wagmi";
import { getAccount } from "wagmi/actions";
import { walletRequestsOptions } from "@/features/pending-requests/wallet-requests-query";
import { useMountedRef } from "@/hooks/useMountedRef";
import { FUNDING_STEP, INTEGRATION_CHOICE_STEP, TERMS_STEP } from "../onboarding-steps";
import { useOnboardingStore } from "../store";
import type { usePerpsFundingRequirement } from "./usePerpsFundingRequirement";

export function useNextStepData(funding: ReturnType<typeof usePerpsFundingRequirement>, onError: (message: string) => void) {
  const client = useQueryClient();
  const config = useConfig();
  const mounted = useMountedRef();
  const inFlight = useRef(false);
  const [waiting, setWaiting] = useState(false);

  function advance(target: number, commit: (step: number) => void) {
    if (inFlight.current) return;
    const source = useOnboardingStore.getState();
    const address = getAccount(config).address;
    function current() {
      const draft = useOnboardingStore.getState();
      return mounted.current && draft.step === source.step && draft.revision === source.revision &&
        draft.integrationMode === source.integrationMode && getAccount(config).address === address;
    }
    function finish(step: number | null) {
      if (step === null || !current()) return;
      if (step === TERMS_STEP && address && source.chainIds.length === 1 && !funding.confirmed) {
        source.setPerpsBalanceSkip({ payer: address, chainId: source.chainIds[0] });
      }
      commit(step);
    }
    function reportError(error: unknown) {
      if (current()) onError(error instanceof Error ? error.message : "Couldn’t load the next step. Try again.");
    }
    try {
      let result: number | null | Promise<number | null> = target;
      if (target === FUNDING_STEP || target === TERMS_STEP) {
        result = funding.nextFundingStep();
      } else if (source.step === INTEGRATION_CHOICE_STEP && address) {
        const options = walletRequestsOptions(address);
        const destination = (data: { perpsIds: string[] }) => data.perpsIds.length ? null : target;
        result = client.fetchQuery(options).then(destination);
      }
      if (!(result instanceof Promise)) { finish(result); return; }
      inFlight.current = true;
      setWaiting(true);
      void result.then(finish).catch(reportError).finally(() => {
        inFlight.current = false;
        if (mounted.current) setWaiting(false);
      });
    } catch (error) {
      reportError(error);
    }
  }
  return { waiting, advance };
}
