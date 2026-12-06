import { CircleAlert, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { WorkspaceEditDialog } from "./WorkspaceEditDialog";
import { WorkspaceCardSkeleton } from "./WorkspaceCardSkeleton";
import { RequestCard } from "./RequestCard";
import { SetupMoreActions } from "./SetupActions";
import type { PendingRequest } from "./request-record";

type Note = { tone: "info" | "warning"; text: string };

/** One status message for the selected setup, most actionable first. */
function statusNote(request: PendingRequest, showReviewNote: boolean): Note | null {
  if (request.pendingEdit) return { tone: "warning", text: "Your earlier changes weren’t saved. Review them to submit them again." };
  if (showReviewNote) return { tone: "info", text: "The Orbs team is reviewing your workspace. Approval can take up to 48 hours. You can build your DEX while you wait." };
  return null;
}

/** Overview of one setup: status, details and integration actions. */
export function SetupDetail({ request, configurationPending, showReviewNote, cancelling, onCancelBusyChange }: {
  request: PendingRequest;
  configurationPending: boolean;
  showReviewNote: boolean;
  cancelling: boolean;
  onCancelBusyChange: (busy: boolean) => void;
}) {
  const note = statusNote(request, showReviewNote);
  const missingUrl = request.kind === "spot" ? !request.dexUrl : request.integrationMode !== "api" && !request.appUrl;
  if (configurationPending) return <WorkspaceCardSkeleton label="Loading workspace configuration" />;
  return <>
    {note ? <p role="status" className={cn("mb-4 flex items-start gap-2.5 rounded-xl px-4 py-3 text-sm leading-relaxed",
      note.tone === "warning" ? "bg-(--warning-bg) text-(--warning-text)" : "bg-(--primary-soft) text-(--secondary-text)")}>
      {note.tone === "warning" ? <CircleAlert size={17} className="mt-0.5 shrink-0" aria-hidden="true" /> : <Info size={17} className="mt-0.5 shrink-0 text-(--link)" aria-hidden="true" />}<span className="min-w-0 flex-1">{note.text}{request.pendingEdit ? <WorkspaceEditDialog request={request} disabled={cancelling} onBusyChange={onCancelBusyChange} recoveryAction /> : null}</span></p> : null}
    <RequestCard request={request} urlAction={missingUrl ? <WorkspaceEditDialog key={`${request.id}-url`} request={request} disabled={cancelling} onBusyChange={onCancelBusyChange} focusUrl /> : undefined}>
      <SetupMoreActions request={request} disabled={cancelling} />
    </RequestCard>

  </>;
}
