import { SpotNetworksDialog } from "./SpotNetworksDialog";
import { PromptDocsLink } from "../components/integration/PromptDocsLink";
import { SPOT_DOCS_URL } from "@/config/links";
import { InlinePromptCard } from "../components/integration/InlinePromptCard";
import { usePromptClipboard } from "../hooks/usePromptClipboard";
import { createSpotIntegrationPrompt, spotPromptSummary, type SpotIntegrationDetails } from "./spot-integration-prompt";

export function InlineSpotPrompt({ setup, disabled = false, compact = false }: { setup: SpotIntegrationDetails; disabled?: boolean; compact?: boolean }) {
  const prompt = createSpotIntegrationPrompt(setup);
  const { copyPrompt } = usePromptClipboard(prompt, "Prompt copied", "spot-integration-prompt-copy");
  const isApp = setup.integrationMode === "ui";
  return <div className="grid gap-4">
    {!compact && <h2 className="text-xl font-semibold">{isApp ? "Build and publish your DEX" : "Add Spot to your DEX"}</h2>}
    {isApp && <p className="text-sm leading-relaxed text-(--secondary-text)">Create your branded Spot trading platform with an AI coding agent.</p>}
    <InlinePromptCard integration={!isApp} summary={spotPromptSummary(setup)}
      networksAction={<SpotNetworksDialog label="View networks" networks={setup.spotNetworks} disabled={disabled} />} prompt={prompt} onCopy={copyPrompt} disabled={disabled}>
      {!isApp && <PromptDocsLink href={SPOT_DOCS_URL}>Spot integration docs</PromptDocsLink>}
    </InlinePromptCard>
  </div>;
}
