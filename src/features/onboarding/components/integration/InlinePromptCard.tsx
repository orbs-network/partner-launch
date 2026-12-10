import { useRef, type ReactNode } from "react";
import { FileText, CircleHelp, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PromptDialog } from "./PromptDialog";
import { PromptDocsLink } from "./PromptDocsLink";

export interface PromptSummary {
  name: string;
  id?: string;
  idLabel?: string;
  networks?: readonly { id: number; name: string; logo?: string }[];
}

export function InlinePromptCard({ prompt, onCopy, summary, integration = false, disabled = false, networksAction, children }: {
  prompt: string; onCopy: () => Promise<boolean>; summary: PromptSummary;
  integration?: boolean; disabled?: boolean; networksAction?: ReactNode; children?: ReactNode;
}) {
  const previewButton = useRef<HTMLButtonElement>(null);
  async function copy() {
    if (!await onCopy()) previewButton.current?.click();
  }
  const steps = [
    ["Copy your setup prompt", "Your DEX settings and integration instructions are included."],
    ["Paste it into your AI coding agent", "Open your project in Codex, Cursor, or Claude Code."],
    integration ? ["Review your integration", "Test the changes in your existing app with your agent."] :
      ["Customize and publish", "Your agent customizes the website to match your brand. Review the preview and publish it when you're happy with the result."],
  ];
  return <section aria-label="Setup prompt" className="grid min-w-0 gap-4">
    <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] auto-rows-[minmax(1.25rem,auto)] items-center gap-x-4 gap-y-2 rounded-[14px] border border-(--edge) bg-(--control-bg) px-4 py-3.5">
      {summary.name && <>
        <dt className="text-[13px] text-(--muted)">DEX name</dt>
        <dd className="m-0 text-right text-sm font-semibold wrap-anywhere">{summary.name}</dd>
      </>}
      <>
        <dt className="text-[13px] text-(--muted)">{summary.idLabel ?? "Dex ID"}</dt>
        <dd className="m-0 text-right font-mono text-sm wrap-anywhere">{summary.id || "Available after submission"}</dd>
      </>
      {networksAction ? <>
        <dt className="text-[13px] text-(--muted)">Networks</dt>
        <dd className="m-0 flex justify-end">{networksAction}</dd>
      </> : !!summary.networks?.length && <>
        <dt className="text-[13px] text-(--muted)">{summary.networks.length === 1 ? "Network" : "Networks"}</dt>
        <dd className="m-0 text-right flex flex-wrap justify-end gap-x-3 gap-y-1 text-sm font-medium">{summary.networks.map(network =>
          <span key={network.id} className="inline-flex items-center gap-1.5">{network.logo && <img src={network.logo} className="size-[18px] shrink-0 rounded-full object-cover" alt="" width={18} height={18} />}{network.name}</span>)}</dd>
      </>}
    </dl>
    <div>
      <h3 className="text-base font-semibold">How it works</h3>
      <ol className="m-0 mt-3 grid list-none p-0">
        {steps.map(([title, text], i) => <li key={title} className="relative flex items-start gap-3 pb-4 last:pb-0 not-last:before:absolute not-last:before:inset-y-0 not-last:before:left-3 not-last:before:w-px not-last:before:bg-(--edge)">
          <span aria-hidden="true" className="relative grid size-6 shrink-0 place-items-center rounded-full bg-(--primary-soft) text-sm font-semibold text-(--link)">{i + 1}</span>
          <div><p className="text-sm leading-6 font-semibold">{title}</p><p className="text-[13px] leading-relaxed text-(--muted)">{text}</p></div>
        </li>)}
      </ol>
    </div>
    <div className="grid grid-cols-1 gap-1">
      <Button type="button" variant="secondary" className="w-full rounded-[12px] border border-(--edge)" disabled={disabled} onClick={() => { void copy(); }}><Copy size={17} />Copy setup prompt</Button>
      <PromptDialog prompt={prompt} onCopy={onCopy} title="Setup prompt" description="Copy these instructions into your AI coding agent."
        copyLabel="Copy setup prompt" trigger={<Button ref={previewButton} type="button" variant="link" disabled={disabled}
          className="min-h-11 max-[720px]:min-h-11 max-[720px]:text-[13px]"><FileText size={16} />View setup prompt</Button>} />
    </div>
    {(!integration || children) && <div className="flex flex-wrap items-center gap-x-4 border-t border-(--edge) pt-1 [&_a]:text-[13px]">
      {!integration && <span className="inline-flex items-center gap-2 text-(--link)"><CircleHelp size={16} aria-hidden="true" /><PromptDocsLink href="https://chatgpt.com/features/codex-get-started/">Getting started with AI coding agents</PromptDocsLink></span>}
      {children}
    </div>}
  </section>;
}
