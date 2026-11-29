import { useIntegrationPrompt, type PromptSetup } from "../../hooks/useIntegrationPrompt";
import { InlinePromptCard } from "./InlinePromptCard";

export function InlineLaunchInstructions({ draft, compact = false }: { draft?: PromptSetup; compact?: boolean }) {
  const { prompt, copyPrompt } = useIntegrationPrompt(draft, "creator");
  return <InlinePromptCard buildStep={compact} eyebrow="Ready-made UI" title="Build your DEX" prompt={prompt} onCopy={copyPrompt}
    description="Copy the setup prompt and paste it into your AI coding agent to customize and publish your DEX with your own branding."
    helper="No coding required" />;
}
