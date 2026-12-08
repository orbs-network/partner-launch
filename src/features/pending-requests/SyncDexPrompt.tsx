import { PERPS_CHANGELOG_URL, SPOT_COMMITS_URL } from "@/config/links";
import { Copy, RefreshCw } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { BuildDexDialog } from "../onboarding/components/integration/BuildDexDialog";
import { PromptDialog } from "../onboarding/components/integration/PromptDialog";
import { PromptDocsLink } from "../onboarding/components/integration/PromptDocsLink";
import { DexChangeList } from "./DexChangeList";
import { usePromptClipboard } from "../onboarding/hooks/usePromptClipboard";
import type { PendingRequest } from "./request-record";
import { createSyncDexPrompt } from "./sync-dex-prompt";
import { fetchDexChanges } from "./dex-changes";

export function SyncDexPrompt({ request, disabled }: { request: PendingRequest; disabled: boolean }) {
  const prompt = createSyncDexPrompt(request);
  const { copyPrompt } = usePromptClipboard(prompt, "Sync prompt copied", "sync-dex-prompt");
  const changes = useQuery({ queryKey: ["dex-changes", request.kind], queryFn: ({ signal }) => fetchDexChanges(request.kind, signal) });
  if (changes.isError || !changes.data?.length) return null;
  return <BuildDexDialog title="Sync DEX changes"
    description="Give this prompt to your coding agent to apply and verify updates, keep your branding and settings, and redeploy if needed."
    trigger={<Button type="button" variant="ghost" size="sm" disabled={disabled} className="min-h-11 min-w-0 justify-start rounded-xl bg-transparent px-3 text-xs whitespace-normal text-(--secondary-text) hover:bg-(--control-hover) sm:text-sm has-[>svg]:px-3"><RefreshCw size={16} className="text-(--link)" aria-hidden="true" />Sync DEX changes</Button>}>
    <div className="flex flex-wrap gap-2 max-[479px]:[&>button]:flex-1">
      <Button type="button" disabled={disabled} onClick={() => { void copyPrompt(); }}>
        <Copy size={16} aria-hidden="true" />Copy sync prompt
      </Button>
      <PromptDialog prompt={prompt} onCopy={copyPrompt} title="Your sync prompt" copyLabel="Copy sync prompt"
        description="Copy these instructions into your coding agent to update your existing DEX."
        trigger={<Button type="button" variant="secondary" disabled={disabled}>View instructions</Button>} />
    </div>
    <section aria-labelledby="dex-changes-list-title" className="mt-5 border-t border-(--edge) pt-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h3 id="dex-changes-list-title" className="text-sm font-semibold">{request.kind === "perps" ? "Recent frontend changes" : "Available changes"}</h3>
        <PromptDocsLink href={request.kind === "spot" ? SPOT_COMMITS_URL : PERPS_CHANGELOG_URL}>{request.kind === "spot" ? "Commit history" : "Full changelog"}</PromptDocsLink>
      </div>
      <DexChangeList changes={changes.data} expandable={request.kind === "perps"} />
    </section>
    <div className="border-t border-(--edge) pt-1">
      <PromptDocsLink href="https://chatgpt.com/features/codex-get-started/">Coding agent guide</PromptDocsLink>
    </div>
  </BuildDexDialog>;
}
