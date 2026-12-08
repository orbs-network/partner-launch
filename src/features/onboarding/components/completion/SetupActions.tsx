import type { ReactNode, RefObject } from "react";
import { Inbox, Plus } from "lucide-react";
import { useWalletRequests } from "@/features/pending-requests/wallet-requests-context";
import { Button } from "@/components/ui/button";

export function SetupActions({ product, onCreateNew, onOpenSetups, createNewButtonRef, busy = false, children }: {
  product: "perps" | "spot";
  onCreateNew: () => void;
  onOpenSetups?: () => void;
  createNewButtonRef: RefObject<HTMLButtonElement | null>;
  busy?: boolean;
  children?: ReactNode;
}) {
  const { canCreateWorkspace } = useWalletRequests();
  return (
    <footer className="mt-6 flex flex-wrap items-center justify-between gap-2" aria-label="Workspace actions">
      {onOpenSetups ? <Button type="button" size="sm" className="min-h-11 rounded-xl px-3 text-[13px]" onClick={onOpenSetups} disabled={busy}><Inbox size={15} aria-hidden="true" />View workspace</Button> : null}
      {children}
      {canCreateWorkspace(product) && <Button ref={createNewButtonRef} type="button" variant="ghost" size="sm" className="min-h-11 rounded-xl px-3 text-[13px]" onClick={onCreateNew} disabled={busy}><Plus size={15} aria-hidden="true" />Create workspace</Button>}
    </footer>
  );
}
