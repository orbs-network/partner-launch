import { useId, useState, type ReactNode } from "react";
import { ArrowRight, Check, Code2, Copy, LayoutTemplate } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PromptDocsLink } from "./PromptDocsLink";
import { PromptDialog } from "./PromptDialog";
import { BuildDexDialog } from "./BuildDexDialog";

/** Shared launch card and prompt dialog for Spot and Perps. */
export function InlinePromptCard({ eyebrow, title, description, helper, children, prompt, onCopy, instructionsLabel = "Full launch instructions", promptTitle, docsUrl, disabled = false, compact = false, buildStep = false }: {
  eyebrow: string;
  title: string;
  description: ReactNode;
  helper: ReactNode;
  children?: ReactNode;
  prompt: string;
  onCopy: () => Promise<boolean>;
  instructionsLabel?: string;
  promptTitle?: string;
  docsUrl?: string;
  disabled?: boolean;
  compact?: boolean;
  buildStep?: boolean;
}) {
  const titleId = useId();
  const launch = instructionsLabel === "Full launch instructions";
  const [manualPrompt, setManualPrompt] = useState<string | null>(null);
  async function copySetupPrompt() {
    const copied = await onCopy();
    if (launch) setManualPrompt(copied ? null : prompt);
  }
  const label = launch ? "Build your DEX" : "Integrate Spot";
  const actions = <section aria-label="Setup prompt" className={cn(compact ? "space-y-5" : "space-y-1", buildStep && "min-[480px]:space-y-5")}>
    <div className="flex flex-col gap-1 min-[480px]:flex-row min-[480px]:items-center min-[480px]:gap-5">
      <Button type="button" variant={compact || (launch && !buildStep) ? "default" : "secondary"} disabled={disabled} onClick={() => { void copySetupPrompt(); }}><Copy size={17} aria-hidden="true" />Copy setup prompt</Button>
      <PromptDialog prompt={prompt} onCopy={onCopy} title={promptTitle ?? (launch ? "Your launch prompt" : "Your integration prompt")} description="Copy this prompt for your developer or a coding assistant."
        trigger={<Button type="button" variant={compact ? "secondary" : "link"} size={compact ? "default" : "sm"} disabled={disabled} className="min-h-11 text-sm">View full instructions</Button>} />
    </div>
    {launch && manualPrompt === prompt && <textarea
      aria-label="Setup prompt for manual copying" readOnly value={prompt} rows={5}
      ref={field => { field?.select(); }}
      className="block w-full resize-y rounded-xl border border-(--edge) bg-(--surface) p-3 text-sm"
    />}
    <div className={`flex flex-wrap items-center gap-x-5 ${compact || launch ? "border-t border-(--edge) pt-1" : ""} [&_a]:text-[13px] ${launch ? "" : "[&_a]:text-(--muted) [&_a:hover]:text-(--link)"}`}>
      <PromptDocsLink href="https://chatgpt.com/features/codex-get-started/">{launch ? "New to AI coding agents? Get started" : "Coding agent guide"}</PromptDocsLink>
      {docsUrl ? <PromptDocsLink href={docsUrl}>Spot integration docs</PromptDocsLink> : null}
      {children}
    </div>
  </section>;
  const details = <>
    <p className="mt-2 text-sm leading-relaxed text-(--secondary-text)">{description}</p>
    {launch ? <p className="mt-1 flex items-center gap-1.5 text-[13px] leading-[1.7] text-(--muted)"><Check size={16} className="shrink-0 text-(--friendly-mint)" aria-hidden="true" />{helper}</p> : null}
  </>;
  if (buildStep) return <Card className="rounded-[22px] border-(--edge) bg-(--control-bg) px-4 pt-4 shadow-none sm:px-5 sm:pt-5 [&>p:first-child]:mt-0">
    {details}
    <div className="mt-3">{actions}</div>
  </Card>;
  if (compact) return actions;
  return <section className="mt-3 rounded-[22px] border border-(--edge) bg-(--control-bg) p-4" aria-labelledby={titleId}>
    <div className="flex items-center gap-3">
      <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-(--primary-soft) text-(--link)" aria-hidden="true">{launch ? <LayoutTemplate size={21} /> : <Code2 size={21} />}</span>
      <div><p className="text-xs font-medium text-(--muted)">Next step</p><h2 id={titleId} className="mt-0.5 text-base font-semibold">{title}</h2></div>
    </div>
    {details}
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
      {launch ? <div className="w-full">{actions}</div>
        : <BuildDexDialog disabled={disabled} title="Spot API integration" description="Use your personalized instructions to add Spot trading to your DEX." trigger={<Button type="button" disabled={disabled} className="w-full">{label}<ArrowRight size={17} aria-hidden="true" /></Button>}>
          <InlinePromptCard compact eyebrow={eyebrow} title={title} description={description} helper={helper} prompt={prompt} onCopy={onCopy} instructionsLabel={instructionsLabel} disabled={disabled} />
        </BuildDexDialog>}
      {!launch && docsUrl ? <div className="flex w-full justify-center"><PromptDocsLink href={docsUrl}>View integration documentation</PromptDocsLink></div> : null}
      {!launch && children}
    </div>
  </section>;
}
