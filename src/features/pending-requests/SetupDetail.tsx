import { CircleAlert, Clock3, Globe2, Info, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { WorkspaceEditDialog } from "./WorkspaceEditDialog";
import { WorkspaceCardSkeleton } from "./WorkspaceCardSkeleton";
import { DexActiveBanner, DexApprovalBanner } from "./DexActiveBanner";
import { RequestCard } from "./RequestCard";
import { SetupMoreActions } from "./SetupActions";
import type { PartnerActivationStatus } from "../onboarding/registry-status";
import type { PendingRequest } from "./request-record";

import type { WebsiteApproval } from "./useRegistryStatus";

type Note = { tone: "info" | "warning"; text: string };
const bannerColors = "border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-400/30 dark:bg-blue-400/10 dark:text-blue-200";

/** One status message for the selected setup, most actionable first. */
function statusNote(request: PendingRequest, showReviewNote: boolean): Note | null {
  if (request.pendingEdit) return { tone: "warning", text: "Your earlier changes weren’t saved. Review them to submit them again." };
  if (showReviewNote) return { tone: "info", text: "The Orbs team is reviewing your workspace. Approval can take up to 48 hours." };
  return null;
}

/** Overview of one setup: status, details and integration actions. */
export function SetupDetail({ request, active, configurationPending, registration, websiteApproval, showReviewNote, cancelling, onCancelBusyChange }: {
  request: PendingRequest;
  active: boolean;
  configurationPending: boolean;
  registration?: PartnerActivationStatus;
  websiteApproval?: WebsiteApproval;
  showReviewNote: boolean;
  cancelling: boolean;
  onCancelBusyChange: (busy: boolean) => void;
}) {
  const note = statusNote(request, showReviewNote);
  const usesWebsite = request.kind === "perps" && request.integrationMode !== "api";
  const pendingApproval = request.kind === "perps" && !!request.affiliateId && registration === "pending";
  const approvedId = request.kind === "perps" && (registration === "registered" || registration === "active") && request.affiliateId;
  const dismissalKey = request.kind === "perps" && active ? `portal-dex-active:${request.id}:${request.appUrlVersion ?? 0}` : undefined;
  const urlEditor = <WorkspaceEditDialog key={request.id} request={request} disabled={cancelling} onBusyChange={onCancelBusyChange} focusUrl />;
  return <>
    {dismissalKey && <DexActiveBanner key={dismissalKey} dismissalKey={dismissalKey} />}
    {approvedId && <DexApprovalBanner key={`${request.id}:${approvedId}`}
      dismissalKey={`portal-dex-id-approved:${request.id}:${approvedId.toUpperCase()}`} colors={bannerColors} />}
    {pendingApproval && <div role="status" className={cn("mb-3 flex items-center gap-3 rounded-xl border px-4 py-3 text-sm font-medium", bannerColors)}>
      <Clock3 size={18} aria-hidden="true" />DEX ID pending approval
    </div>}
    {usesWebsite && !request.appUrl && <div className={cn("mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-xl border px-4 py-3 sm:py-2", bannerColors)}>
      <p className="flex items-center gap-3 text-sm font-medium"><Globe2 size={18} className="shrink-0" aria-hidden="true" />Your website URL is required to activate trading.</p>
      {urlEditor}
    </div>}
    {websiteApproval === "pending" && <div role="status" className="mb-4 flex items-center gap-3 rounded-xl border border-(--edge) bg-(--primary-soft) px-4 py-3 text-sm font-medium">
      <LoaderCircle size={18} className="shrink-0 animate-spin text-(--link) motion-reduce:animate-none" aria-hidden="true" />
      <span>Website URL added. Waiting for approval.</span>
    </div>}
    {configurationPending ? <WorkspaceCardSkeleton label="Loading workspace configuration" /> : <>
      {note ? <p role="status" className={cn("mb-4 flex items-start gap-2.5 rounded-xl px-4 py-3 text-sm leading-relaxed",
        note.tone === "warning" ? "bg-(--warning-bg) text-(--warning-text)" : "bg-(--primary-soft) text-(--secondary-text)")}>
        {note.tone === "warning" ? <CircleAlert size={17} className="mt-0.5 shrink-0" aria-hidden="true" /> : <Info size={17} className="mt-0.5 shrink-0 text-(--link)" aria-hidden="true" />}<span className="min-w-0 flex-1">{note.text}{request.pendingEdit ? <WorkspaceEditDialog request={request} disabled={cancelling} onBusyChange={onCancelBusyChange} recoveryAction /> : null}</span></p> : null}
      <RequestCard request={request} websiteApproval={websiteApproval} urlAction={usesWebsite && request.appUrl ? urlEditor : undefined}>
        <SetupMoreActions request={request} disabled={cancelling} />
      </RequestCard>
    </>}
  </>;
}
