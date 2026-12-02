import { CircleAlert, Globe, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import type { useSetupStatus } from "./useSetupStatus";
import { useSpotConfigStatus } from "./useSpotConfigStatus";
import { WorkspaceEditDialog } from "./WorkspaceEditDialog";
import { WorkspaceCardSkeleton } from "./WorkspaceCardSkeleton";
import { RequestCard } from "./RequestCard";
import { SetupMoreActions } from "./SetupActions";
import type { PendingRequest } from "./request-record";

type Note = { tone: "info" | "warning"; text: string };

/** One status message for the selected setup, most actionable first. */
function statusNote(request: PendingRequest, status: "pending" | "approved", live: boolean): Note | null {
  if (request.pendingEdit) return { tone: "warning", text: "Your earlier changes weren’t saved. Open Edit to submit them again." };
  // Approved and live states are shown by the header progress, so only review guidance needs a note.
  if (live || status === "approved") return null;
  const reviewed = request.kind === "perps" || request.notification === "telegram";
  if (reviewed) return { tone: "info", text: request.kind === "spot" ? "The Orbs team is reviewing your setup. Approval can take up to 48 hours. You can build your DEX while you wait." : "The Orbs team is reviewing your setup. You can build your DEX while you wait." };
  return null;
}

/** Overview of one setup: status, details and integration actions. */
export function SetupDetail({ request, status, live, cancelling, onCancelBusyChange }: {
  request: PendingRequest;
  status: "pending" | "approved";
  live: ReturnType<typeof useSetupStatus>;
  cancelling: boolean;
  onCancelBusyChange: (busy: boolean) => void;
}) {
  const spot = useSpotConfigStatus(request.kind === "spot" ? request : undefined);
  const isLive = request.kind === "perps" ? live.live : spot.ready && !spot.isError;
  const effectiveStatus = request.kind === "perps" && request.affiliateId ? live.registryStatus === "approved" || live.registryStatus === "ready" ? "approved" : "pending" : status;
  const configurationPending = request.kind === "spot" ? spot.eligible && !spot.data && !spot.isError : live.configurationPending;
  const configurationError = request.kind === "spot" ? spot.eligible && spot.isError : live.configurationError;
  const hideStatus = configurationPending || configurationError;
  const note = !request.pendingEdit && hideStatus ? null : statusNote(request, effectiveStatus, isLive);
  const showUrlBanner = request.kind === "perps" && request.integrationMode !== "api" && !request.appUrl;
  const showUrl = request.kind !== "perps" || request.integrationMode !== "api";
  if (configurationPending) return <WorkspaceCardSkeleton label="Loading workspace configuration" />;
  return <>
    {note ? <p role="status" className={cn("mb-4 flex items-start gap-2.5 rounded-xl px-4 py-3 text-sm leading-relaxed",
      note.tone === "warning" ? "bg-(--warning-bg) text-(--warning-text)" : "bg-(--primary-soft) text-(--secondary-text)")}>
      {note.tone === "warning" ? <CircleAlert size={17} className="mt-0.5 shrink-0" aria-hidden="true" /> : <Info size={17} className="mt-0.5 shrink-0 text-(--link)" aria-hidden="true" />}<span className="min-w-0 flex-1">{note.text}</span></p> : null}
    {showUrlBanner ? <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl bg-(--primary-soft) px-4 py-4">
      <Globe size={22} className="shrink-0 text-(--link)" aria-hidden="true" />
      <div className="min-w-[180px] flex-1"><p className="text-sm font-semibold">Add your website URL</p><p className="mt-1 text-sm text-(--secondary-text)">Add your website URL so the team can allow its origin and activate your workspace.</p></div>
      <WorkspaceEditDialog key={`${request.id}-url-banner`} request={request} disabled={cancelling} onBusyChange={onCancelBusyChange} focusUrl bannerAction />
    </div> : null}
    <RequestCard request={request} urlAction={showUrl && !(request.kind === "perps" ? request.appUrl : request.dexUrl) ? <WorkspaceEditDialog key={`${request.id}-url`} request={request} disabled={cancelling} onBusyChange={onCancelBusyChange} focusUrl /> : undefined}>
      <SetupMoreActions request={request} disabled={cancelling} />
    </RequestCard>

  </>;
}
