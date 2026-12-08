import { useState } from "react";
import { chainById } from "../../../config/chains";
import { createIntegrationPrompt } from "../integration-prompt";
import { useOnboardingStore } from "../store";
import { usePromptClipboard } from "./usePromptClipboard";
import type { OnboardingDraft } from "../state/types";

export type PromptSetup = Pick<OnboardingDraft, "partnerName" | "chainIds" | "launchPath" | "displayName" | "setupRequestReceipt" | "affiliateSource"> & { affiliateId?: string };

export function useIntegrationPrompt(draft?: PromptSetup, path?: OnboardingDraft["launchPath"]) {
  const partnerName = useOnboardingStore((state) => state.partnerName);
  const chainIds = useOnboardingStore((state) => state.chainIds);
  const launchPath = useOnboardingStore((state) => state.launchPath);
  const displayName = useOnboardingStore((state) => state.displayName);
  const receipt = useOnboardingStore(state => state.setupRequestReceipt);
  const affiliateSource = useOnboardingStore(state => state.affiliateSource);
  // Always subscribe in the same order; an explicit saved copy owns the handoff data.
  const details: PromptSetup = draft ?? { partnerName, chainIds, launchPath, displayName, setupRequestReceipt: receipt, affiliateSource };
  const reviewOnly = details.setupRequestReceipt?.reviewOnly;
  // A restored draft can still contain an old suggestion. Workspace creation assigns the final code.
  const savedCode = details.affiliateId ?? details.setupRequestReceipt?.affiliateId;
  const hasKnownCode = details.affiliateSource === "wallet" || (details.setupRequestReceipt && details.affiliateSource);
  const affiliateId = reviewOnly ? undefined : savedCode ?? (hasKnownCode ? details.partnerName : undefined);
  const legacyPartnerId = !reviewOnly && !affiliateId && !details.affiliateSource && (draft || details.setupRequestReceipt) ? details.partnerName : undefined;
  // The integration choice changes the instructions, never the submitted setup.
  const promptPath = path ?? details.launchPath;
  const scope = JSON.stringify([promptPath, affiliateId, legacyPartnerId, details.displayName, details.chainIds, draft?.setupRequestReceipt?.requestId]);
  const [brandingChoice, setBrandingChoice] = useState({ scope, chosen: false });
  if (brandingChoice.scope !== scope) setBrandingChoice({ scope, chosen: false });
  const chooseBranding = promptPath !== "api" && brandingChoice.scope === scope && brandingChoice.chosen;
  const prompt = createIntegrationPrompt({
    affiliateId, legacyPartnerId, requestedPartnerId: reviewOnly ? details.partnerName : undefined,
    networks: details.chainIds.map(id => `${chainById(id)?.name ?? "Network"} (chain ID ${id})`),
    launchPath: promptPath,
    displayName: details.displayName,
    chooseBranding,
    portalOrigin: typeof window === "undefined" ? undefined : window.location.origin,
  });
  const { copied, copyPrompt } = usePromptClipboard(prompt, promptPath === "api" ? "Prompt copied" : "Instructions copied", "integration-prompt-copy");

  function setChooseBranding(chosen: boolean) {
    setBrandingChoice({ scope, chosen });
  }

  return { prompt, copied, copyPrompt, chooseBranding, setChooseBranding };
}
