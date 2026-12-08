import { useEffect, useRef, type RefObject } from "react";
import { Check } from "lucide-react";
import { Card } from "@/components/ui/card";
import { CompletionSummary } from "./components/completion/CompletionSummary";
import { BuildApp } from "./components/completion/BuildApp";
import { hasSetupRequestReceipt } from "./setup-request-receipt";
import { useSetupExport } from "./hooks/useSetupExport";
import { SharePreviewDialog } from "./components/completion/SharePreviewDialog";
import { ActivationChecklist } from "./components/completion/ActivationChecklist";
import { SetupActions } from "./components/completion/SetupActions";
import { SetupLabel } from "./components/SetupLabel";


export function SetupComplete({ onCreateNew, onOpenSetups, createNewButtonRef, busy = false }: {
  onCreateNew: () => void;
  onOpenSetups?: (id: string, product: "perps" | "spot") => void;
  createNewButtonRef: RefObject<HTMLButtonElement | null>;
  busy?: boolean;
}) {
  const { draft } = useSetupExport();
  const receipt = hasSetupRequestReceipt(draft) ? draft.setupRequestReceipt : undefined;
  const creator = draft.integrationMode ? draft.integrationMode === "ui" : draft.launchPath !== "api";
  const displayName = draft.displayName || draft.partnerName;
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);
  return (
    <Card className="block rounded-[27px] border border-(--edge) bg-(--surface) p-[30px] shadow-[0_8px_32px_var(--card-shadow)] max-[767px]:min-h-fit max-[767px]:flex-1 max-[720px]:px-[21px] max-[720px]:py-[25px] max-[370px]:px-[18px] max-[370px]:py-[23px]" role="region" aria-labelledby="complete-title">
      <SetupLabel product="perps" />
      <header className="flex items-center gap-3.5 max-[720px]:gap-[11px]">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-[18px] bg-(--friendly-mint-bg) text-(--friendly-mint) max-[720px]:size-[42px]"><Check size={25} aria-hidden="true" /></span>
        <div className="min-w-0">
          <h1 id="complete-title" className="m-0 text-[27px] leading-[1.3] font-semibold tracking-[-0.85px] focus:outline-none max-[720px]:text-2xl max-[370px]:text-[22px]" ref={headingRef} tabIndex={-1}>{receipt?.reviewOnly ? "Setup submitted" : "Workspace created"}</h1>
        </div>
      </header>
      <ActivationChecklist draft={draft} receipt={receipt} />
      {!creator && <BuildApp launchPath={draft.launchPath} draft={draft} />}
      <section id="completion-details" className="mt-5 border-t border-(--edge) pt-4" aria-labelledby="setup-details-title">
        <h2 id="setup-details-title" className="text-sm font-medium">Workspace details</h2>
        <CompletionSummary
          appUrl={draft.appUrl} integrationMode={draft.integrationMode} displayName={draft.displayName} partnerName={draft.partnerName} chainIds={draft.chainIds} revenueWallet={draft.revenueWallet} requestedCreatorShareBps={draft.requestedCreatorShareBps} builderFeeTenthsBps={draft.builderFeeTenthsBps} launchPath={draft.launchPath}
        />
      </section>
      <SetupActions product="perps" onCreateNew={onCreateNew} onOpenSetups={onOpenSetups ? () => onOpenSetups(receipt?.requestId ?? draft.partnerName, "perps") : undefined} createNewButtonRef={createNewButtonRef} busy={busy}>
        {creator ? <SharePreviewDialog displayName={displayName} partnerId={draft.partnerName} brandColor={draft.brandColor} logoDataUrl={draft.logoDataUrl} busy={busy} /> : null}
      </SetupActions>
    </Card>
  );
}
