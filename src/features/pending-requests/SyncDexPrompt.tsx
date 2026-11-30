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
    trigger={<Button type="button" variant="secondary" size="sm" disabled={disabled} className="h-11 rounded-xl px-4 text-sm has-[>svg]:px-4"><RefreshCw size={16} aria-hidden="true" />Sync DEX changes</Button>}>
    <InlinePromptCard compact eyebrow="Existing DEX" title="Sync DEX changes" description="" helper="" prompt={prompt} onCopy={copyPrompt} instructionsLabel="Full sync instructions" promptTitle="Your sync prompt" disabled={disabled} />
  </BuildDexDialog>;
}
