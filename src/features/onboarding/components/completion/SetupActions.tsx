import type { ReactNode } from "react";
import { Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";

export function SetupActions({ onOpenSetups, busy = false, children }: {
  onOpenSetups?: () => void;
  busy?: boolean;
  children?: ReactNode;
}) {
  return (
    <footer className="mt-6 flex flex-wrap items-center justify-between gap-2" aria-label="Setup actions">
      {onOpenSetups ? <Button type="button" size="sm" className="min-h-11 rounded-xl px-3 text-[13px]" onClick={onOpenSetups} disabled={busy}><Inbox size={15} aria-hidden="true" />View setup</Button> : null}
      {children}
    </footer>
  );
}
