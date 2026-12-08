import { useIntegrationPrompt, type PromptSetup } from "../../hooks/useIntegrationPrompt";
import { InlinePromptCard } from "./InlinePromptCard";

export function InlineLaunchInstructions({ draft, compact = false }: { draft?: PromptSetup; compact?: boolean }) {
  const { prompt, copyPrompt } = useIntegrationPrompt(draft, "creator");
  return <InlinePromptCard buildStep={compact} eyebrow="Ready-made UI" title="Build your DEX" prompt={prompt} onCopy={copyPrompt}
    description="Give this prompt to your AI coding agent to build your Perps DEX, add your branding, and publish it online. Once published, you’ll have a URL to share with traders."
    helper="No coding required" />;
}
