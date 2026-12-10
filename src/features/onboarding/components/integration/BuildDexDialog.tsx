import type { ReactElement, ReactNode } from "react";
import { LayoutTemplate, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function BuildDexDialog({ children, disabled = false, trigger, title = "Build and publish your DEX", description = "Create your branded trading platform with an AI coding agent." }: { children: ReactNode; disabled?: boolean; trigger?: ReactElement; title?: string; description?: string }) {
  return <Dialog>
    <DialogTrigger asChild>{trigger ?? <Button type="button" disabled={disabled} className="w-full"><LayoutTemplate size={17} aria-hidden="true" />Build your DEX</Button>}</DialogTrigger>
    <DialogContent className="md:max-h-[calc(100dvh-32px)] md:w-[680px] md:overflow-y-auto md:p-6">
      <span className="mb-4 grid size-12 place-items-center rounded-xl bg-(--primary-soft) text-(--link)" aria-hidden="true"><Sparkles size={23} /></span>
      <DialogTitle className="pr-10 text-[23px] font-semibold">{title}</DialogTitle>
      <DialogDescription className="mt-2 text-sm leading-relaxed text-(--secondary-text)">{description}</DialogDescription>
      <div className="mt-5">{children}</div>
    </DialogContent>
  </Dialog>;
}
