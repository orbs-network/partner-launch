import { ChartHelp } from "./ChartHelp";
import type { ReactNode } from "react";
import { FullscreenChartContext } from "./fullscreen-chart-context";
import { Expand } from "lucide-react";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "./ui/dialog";

export function FullscreenChart({ title, description, caption, controls, children }: {
  title: string;
  description?: string;
  caption?: string;
  controls?: ReactNode;
  children: ReactNode;
}) {
  return <Dialog>
    <DialogTrigger asChild>
      <Button type="button" variant="ghost" size="icon" title="Full screen" aria-label={`Open ${title} in full screen`}
        className="size-11 shrink-0 rounded-md text-(--muted) hover:text-(--text) md:pointer-fine:size-8">
        <Expand size={15} aria-hidden="true" />
      </Button>
    </DialogTrigger>
    <DialogContent fullscreen className="flex min-h-0 flex-col overflow-y-auto p-4 sm:p-7">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3 md:pr-12">
        <div className="flex items-center max-md:w-full max-md:pr-12"><DialogTitle className="text-xl">{title}</DialogTitle><ChartHelp title={title} caption={caption} note={description !== caption ? description : undefined} /></div>
        {controls && <div className="flex min-w-0 flex-wrap items-center gap-1.5 max-md:w-full">{controls}</div>}
      </header>
      <DialogDescription className="sr-only">{description ?? `${title} chart in full screen.`}</DialogDescription>
      <FullscreenChartContext value={true}>{children}</FullscreenChartContext>
    </DialogContent>
  </Dialog>;
}
