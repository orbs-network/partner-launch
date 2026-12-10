import { CircleAlert, Globe2 } from "lucide-react";
import { WorkspaceBanner } from "./WorkspaceBanner";
import { WORKSPACE_REVIEW_MESSAGE, SPOT_REVIEW_MESSAGE } from "../onboarding/workspace-review-message";
import { WorkspaceEditDialog } from "./WorkspaceEditDialog";
import { WorkspaceCardSkeleton } from "./WorkspaceCardSkeleton";
import { DexActiveBanner, DexApprovalBanner } from "./DexActiveBanner";
import { RequestCard } from "./RequestCard";
import { SetupMoreActions } from "./SetupActions";
import type { PartnerActivationStatus } from "../onboarding/registry-status";
import type { PendingRequest } from "./request-record";

import type { WebsiteApproval } from "./useRegistryStatus";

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
  const usesWebsite = request.kind === "perps" && request.integrationMode !== "api";
  const pendingApproval = request.kind === "perps" && !!request.affiliateId && registration === "pending";
  const approvedId = request.kind === "perps" && (registration === "registered" || registration === "active") && request.affiliateId;
  const dismissalKey = request.kind === "perps" && active ? `portal-dex-active:${request.id}:${request.appUrlVersion ?? 0}` : undefined;
  const urlEditor = <WorkspaceEditDialog key={request.id} request={request} disabled={cancelling || !!request.deliveryPending} onBusyChange={onCancelBusyChange} focusUrl />;
  return <>
    {request.deliveryPending && <WorkspaceBanner>Your workspace is saved. Team notification is pending. Your payment is recorded.</WorkspaceBanner>}
    {dismissalKey && <DexActiveBanner key={dismissalKey} dismissalKey={dismissalKey} />}
    {approvedId && <DexApprovalBanner key={`${request.id}:${approvedId}`}
      dismissalKey={`portal-dex-id-approved:${request.id}:${approvedId.toUpperCase()}`} />}
    {(pendingApproval || websiteApproval === "pending") && <WorkspaceBanner>{WORKSPACE_REVIEW_MESSAGE}</WorkspaceBanner>}
    {usesWebsite && !request.appUrl && <WorkspaceBanner icon={Globe2} action={urlEditor}>
      Your website URL is required to activate trading.
    </WorkspaceBanner>}
    {configurationPending ? <WorkspaceCardSkeleton label="Loading workspace configuration" /> : <>
      {request.hasPendingEdit || request.pendingEdit ? <WorkspaceBanner icon={CircleAlert} warning action={<WorkspaceEditDialog request={request}
        disabled={cancelling || !!request.deliveryPending} onBusyChange={onCancelBusyChange} recoveryAction />}>
        Your earlier changes weren’t saved. Review them to submit them again.
      </WorkspaceBanner> : showReviewNote && <WorkspaceBanner>{SPOT_REVIEW_MESSAGE}</WorkspaceBanner>}
      <RequestCard request={request} websiteApproval={websiteApproval} urlAction={usesWebsite && request.appUrl ? urlEditor : undefined}>
        <SetupMoreActions request={request} disabled={cancelling} />
      </RequestCard>
    </>}
  </>;
}
