import { useIntegrationPrompt, type PromptSetup } from "../../hooks/useIntegrationPrompt";
import { InlinePromptCard } from "./InlinePromptCard";

export function InlineLaunchInstructions({ draft, compact = false }: { draft?: PromptSetup; compact?: boolean }) {
  const { prompt, copyPrompt, summary } = useIntegrationPrompt(draft, "creator");
  return <div className="grid gap-4">
    {!compact && <h2 className="text-xl font-semibold">Build and publish your DEX</h2>}
    <p className="text-sm leading-relaxed text-(--secondary-text)">Create your branded Perps trading platform with an AI coding agent.</p>
    <InlinePromptCard summary={summary} prompt={prompt} onCopy={copyPrompt} />
  </div>;
}
