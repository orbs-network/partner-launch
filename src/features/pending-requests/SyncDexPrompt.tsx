import { RefreshCw } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { BuildDexDialog } from "../onboarding/components/integration/BuildDexDialog";
import { InlinePromptCard } from "../onboarding/components/integration/InlinePromptCard";
import { usePromptClipboard } from "../onboarding/hooks/usePromptClipboard";
import type { PendingRequest } from "./request-record";
import { createSyncDexPrompt } from "./sync-dex-prompt";
import { fetchDexChanges } from "./dex-changes";

export function SyncDexPrompt({ request, disabled }: { request: PendingRequest; disabled: boolean }) {
  const prompt = createSyncDexPrompt(request);
  const { copyPrompt } = usePromptClipboard(prompt, "Sync prompt copied", "sync-dex-prompt");
  const changes = useQuery({ queryKey: ["dex-changes", request.kind], queryFn: ({ signal }) => fetchDexChanges(request.kind, signal) });
  if (changes.isError && !changes.data) return <Button type="button" variant="ghost" size="sm" className="min-h-11 text-xs" onClick={() => void changes.refetch()} disabled={disabled || changes.isFetching}>Couldn’t load DEX changes. Try again</Button>;
  if (!changes.data?.length) return null;
  return <BuildDexDialog title="Sync DEX changes"
    description="Use this prompt to bring the latest official updates into your existing DEX while preserving your branding and configuration. Your coding agent will check for changes, verify the update, and redeploy your existing site if needed."
    trigger={<Button type="button" variant="ghost" size="sm" disabled={disabled} className="min-h-11 min-w-0 justify-start rounded-xl bg-transparent px-3 text-xs whitespace-normal text-(--secondary-text) hover:bg-(--control-hover) sm:text-sm has-[>svg]:px-3"><RefreshCw size={16} className="text-(--link)" aria-hidden="true" />Sync DEX changes</Button>}>
    <section aria-labelledby="dex-changes-list-title">
      <h3 id="dex-changes-list-title" className="text-sm font-semibold">Available changes</h3>
      <ul className="mt-3 divide-y divide-(--edge)">{changes.data.map(change => <li key={change.id} className="py-3 first:pt-0">
        <time dateTime={change.date} className="text-xs text-(--muted)">{new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${change.date}T00:00:00Z`))}</time>
        <p className="mt-1 text-sm font-medium">{change.title}</p><p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-(--secondary-text)">{change.description}</p>
      </li>)}</ul>
    </section>
    <InlinePromptCard compact eyebrow="Existing DEX" title="Sync DEX changes" description="" helper="" prompt={prompt} onCopy={copyPrompt} instructionsLabel="Full sync instructions" promptTitle="Your sync prompt" disabled={disabled} />
  </BuildDexDialog>;
}
