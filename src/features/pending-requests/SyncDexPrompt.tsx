import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BuildDexDialog } from "../onboarding/components/integration/BuildDexDialog";
import { InlinePromptCard } from "../onboarding/components/integration/InlinePromptCard";
import { usePromptClipboard } from "../onboarding/hooks/usePromptClipboard";
import type { PendingRequest } from "./request-record";
import { createSyncDexPrompt } from "./sync-dex-prompt";

export function SyncDexPrompt({ request, disabled }: { request: PendingRequest; disabled: boolean }) {
  const prompt = createSyncDexPrompt(request);
  const { copyPrompt } = usePromptClipboard(prompt, "Sync prompt copied", "sync-dex-prompt");
  return <BuildDexDialog title="Sync DEX changes"
    description="Use this prompt to bring the latest official updates into your existing DEX while preserving your branding and configuration. Your coding agent will check for changes, verify the update, and redeploy your existing site if needed."
    trigger={<Button type="button" variant="ghost" size="sm" disabled={disabled} className="min-h-11 min-w-0 justify-start rounded-xl bg-transparent px-3 text-xs whitespace-normal text-(--secondary-text) hover:bg-(--control-hover) sm:text-sm has-[>svg]:px-3"><RefreshCw size={16} className="text-(--link)" aria-hidden="true" />Sync DEX changes</Button>}>
    <InlinePromptCard compact eyebrow="Existing DEX" title="Sync DEX changes" description="" helper="" prompt={prompt} onCopy={copyPrompt} instructionsLabel="Full sync instructions" promptTitle="Your sync prompt" disabled={disabled} />
  </BuildDexDialog>;
}
