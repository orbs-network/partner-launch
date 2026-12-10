import { useState } from "react";
import { chainById, chainLogo } from "../../../config/chains";
import { createIntegrationPrompt } from "../integration-prompt";
import { useOnboardingStore } from "../store";
import { usePromptClipboard } from "./usePromptClipboard";
import type { OnboardingDraft } from "../state/types";

export type PromptSetup = Pick<OnboardingDraft, "partnerName" | "chainIds" | "launchPath" | "displayName" | "setupRequestReceipt" | "affiliateSource" | "proposedDexId"> & { affiliateId?: string };

export function perpsPromptIdentity(details: PromptSetup, saved = false) {
  const reviewOnly = details.setupRequestReceipt?.reviewOnly;
  // Submitted and wallet-owned codes take precedence over the active draft’s proposed code.
  const savedCode = details.affiliateId ?? details.setupRequestReceipt?.affiliateId;
  const hasKnownCode = details.affiliateSource === "wallet" || (details.setupRequestReceipt && details.affiliateSource);
  const affiliateId = reviewOnly ? undefined : savedCode ?? (hasKnownCode ? details.partnerName : undefined);
  const proposed = !reviewOnly && !affiliateId && !details.setupRequestReceipt ? details.proposedDexId : undefined;
  const legacyPartnerId = !reviewOnly && !affiliateId && !proposed && !details.affiliateSource && (saved || details.setupRequestReceipt) ? details.partnerName : undefined;
  return { reviewOnly, affiliateId, proposed, legacyPartnerId,
    id: affiliateId ?? proposed ?? legacyPartnerId ?? (reviewOnly ? details.partnerName : undefined),
    idLabel: proposed ? "Provisional Dex ID" : legacyPartnerId ? "Saved partner ID" : reviewOnly ? "Requested Dex ID" : "Dex ID",
  };
}

export function useIntegrationPrompt(draft?: PromptSetup, path?: OnboardingDraft["launchPath"]) {
  const partnerName = useOnboardingStore((state) => state.partnerName);
  const chainIds = useOnboardingStore((state) => state.chainIds);
  const launchPath = useOnboardingStore((state) => state.launchPath);
  const displayName = useOnboardingStore((state) => state.displayName);
  const receipt = useOnboardingStore(state => state.setupRequestReceipt);
  const affiliateSource = useOnboardingStore(state => state.affiliateSource);
  const proposedDexId = useOnboardingStore(state => state.proposedDexId);
  // Always subscribe in the same order; an explicit saved copy owns the handoff data.
  const details: PromptSetup = draft ?? { partnerName, chainIds, launchPath, displayName, setupRequestReceipt: receipt, affiliateSource, proposedDexId };
  const { reviewOnly, affiliateId, proposed, legacyPartnerId, id, idLabel } = perpsPromptIdentity(details, !!draft);
  // The integration choice changes the instructions, never the submitted setup.
  const promptPath = path ?? details.launchPath;
  const scope = JSON.stringify([promptPath, affiliateId, proposed, legacyPartnerId, details.displayName, details.chainIds, draft?.setupRequestReceipt?.requestId]);
  const [brandingChoice, setBrandingChoice] = useState({ scope, chosen: false });
  if (brandingChoice.scope !== scope) setBrandingChoice({ scope, chosen: false });
  const chooseBranding = promptPath !== "api" && brandingChoice.scope === scope && brandingChoice.chosen;
  const prompt = createIntegrationPrompt({
    affiliateId: affiliateId ?? proposed, provisional: !!proposed, legacyPartnerId, requestedPartnerId: reviewOnly ? details.partnerName : undefined,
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

  const summary = {
    name: details.displayName, id, idLabel,
    networks: details.chainIds.map(id => ({ id, name: id === 42161 ? "Arbitrum One" : chainById(id)?.name ?? String(id), logo: chainById(id) ? chainLogo(id) : undefined })),
  };
  return { summary, prompt, copied, copyPrompt, chooseBranding, setChooseBranding };
}
