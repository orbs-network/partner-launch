import type { ComponentProps } from "react";
import { Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { CreatorLaunchCard } from "./CreatorLaunchCard";

export function SharePreviewDialog({ busy = false, ...props }: ComponentProps<typeof CreatorLaunchCard> & { busy?: boolean }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="sm" disabled={busy} className="min-h-11 rounded-xl px-3 text-[13px]">
          <Share2 size={16} aria-hidden="true" /> Share workspace
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-32px)] overflow-y-auto md:w-[668px]">
        <DialogTitle className="pr-11 text-[26px] leading-tight font-semibold tracking-tight">Share your DEX</DialogTitle>
        <DialogDescription className="mt-2 text-[13px]">Download your banner to attach it on X or share it anywhere.</DialogDescription>
        <div className="mt-5">
          <CreatorLaunchCard {...props} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
