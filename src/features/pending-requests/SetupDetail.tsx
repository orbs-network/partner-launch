import { Code2, Rocket, CircleAlert, CircleCheck, Globe, Info, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { API_GUIDE_URL, SPOT_DOCS_URL } from "@/config/links";
import { PromptDocsLink } from "../onboarding/components/integration/PromptDocsLink";
import { cn } from "@/lib/utils";
import type { useSetupStatus } from "./useSetupStatus";
import { useSpotConfigStatus } from "./useSpotConfigStatus";
import { WorkspaceEditDialog } from "./WorkspaceEditDialog";
import { WorkspaceCardSkeleton } from "./WorkspaceCardSkeleton";
import { RequestCard } from "./RequestCard";
import { SpotIntegrationPrompt } from "../onboarding/spot/SpotIntegrationPrompt";
import { IntegrationPrompt } from "../onboarding/components/integration/IntegrationPrompt";
import { SyncDexPrompt } from "./SyncDexPrompt";
import type { PendingRequest } from "./request-record";

type Note = { tone: "info" | "success" | "warning"; text: string };

/** One status message for the selected setup, most actionable first. */
function statusNote(request: PendingRequest, status: "pending" | "approved", live: boolean): Note | null {
  if (request.pendingEdit) return { tone: "warning", text: "Your earlier changes weren’t saved. Open Edit to submit them again." };
  // Live needs no note: the page title already carries the Active badge.
  if (live) return null;
  if (request.kind === "perps" && request.affiliateId && status === "approved") return { tone: "success", text: request.appUrl ? "Your affiliate ID is registered. Your website origin needs to be allowed before this workspace is active." : "Your affiliate ID is registered." };
  if (status === "approved") return { tone: "success", text: "Your setup is approved. You can start trading in your DEX once trading is enabled." };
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
  const showUrlBanner = request.kind === "perps" && !request.appUrl;
  const showPendingInNote = effectiveStatus === "pending" && !isLive && note?.tone === "info";
  const NoteIcon = showPendingInNote ? LoaderCircle : note?.tone === "success" ? CircleCheck : note?.tone === "warning" ? CircleAlert : Info;
  // Lead with the path the partner chose. Syncing pulls template updates, so it is offered only for a template-built DEX.
  const integrating = request.integrationMode === (request.kind === "spot" ? "existing" : "api");
  const primaryClass = "col-span-2 h-11 rounded-xl px-4 text-sm has-[>svg]:px-4";
  const secondaryClass = "min-h-11 min-w-0 justify-start rounded-xl bg-transparent px-3 text-xs whitespace-normal text-(--secondary-text) hover:bg-(--control-hover) sm:text-sm has-[>svg]:px-3";
  const buildTrigger = integrating
    ? <Button type="button" variant="ghost" size="sm" disabled={cancelling} className={secondaryClass}><Rocket size={16} className="text-(--link)" aria-hidden="true" />Build a new DEX</Button>
    : <Button type="button" size="sm" disabled={cancelling} className={primaryClass}><Rocket size={16} aria-hidden="true" />Build your DEX</Button>;
  const apiTrigger = integrating
    ? <Button type="button" size="sm" disabled={cancelling} className={primaryClass}><Code2 size={16} aria-hidden="true" />{request.kind === "spot" ? "Integrate Spot" : "API integration"}</Button>
    : <Button type="button" variant="ghost" size="sm" disabled={cancelling} className={secondaryClass}><Code2 size={16} className="text-(--link)" aria-hidden="true" />API integration</Button>;
  const buildPrompt = request.kind === "perps"
    ? <IntegrationPrompt launchPath="creator" draft={{ partnerName: request.affiliateId ?? "", displayName: request.appName, chainIds: request.chainIds, launchPath: "creator" }} trigger={buildTrigger} />
    : <SpotIntegrationPrompt setup={{ ...request, integrationMode: "ui" }} trigger={buildTrigger} />;
  const apiPrompt = request.kind === "perps"
    ? <IntegrationPrompt guided launchPath="api" draft={{ partnerName: request.affiliateId ?? "", displayName: request.appName, chainIds: request.chainIds, launchPath: "api" }} trigger={apiTrigger}><PromptDocsLink href={API_GUIDE_URL}>API integration docs</PromptDocsLink></IntegrationPrompt>
    : <SpotIntegrationPrompt guided setup={{ ...request, integrationMode: "existing" }} trigger={apiTrigger}><PromptDocsLink href={SPOT_DOCS_URL}>Spot integration docs</PromptDocsLink></SpotIntegrationPrompt>;
  const edit = <WorkspaceEditDialog key={request.id} request={request} disabled={cancelling} onBusyChange={onCancelBusyChange} />;
  if (configurationPending) return <WorkspaceCardSkeleton label="Loading workspace configuration" />;
  return <>
    {note ? <p role="status" className={cn("mb-4 flex items-start gap-2.5 rounded-xl px-4 py-3 text-sm leading-relaxed",
      note.tone === "warning" ? "bg-(--warning-bg) text-(--warning-text)" : "bg-(--primary-soft) text-(--secondary-text)")}>
      <NoteIcon size={17} className={cn("mt-0.5 shrink-0", note.tone !== "warning" && "text-(--link)", showPendingInNote && "animate-spin motion-reduce:animate-none")} aria-hidden="true" /><span className="min-w-0 flex-1">{showPendingInNote ? <strong className="mb-1 block font-semibold text-(--text)">Approval pending</strong> : null}{note.text}</span></p> : null}
    {showUrlBanner ? <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl bg-(--primary-soft) px-4 py-4">
      <Globe size={22} className="shrink-0 text-(--link)" aria-hidden="true" />
      <div className="min-w-[180px] flex-1"><p className="text-sm font-semibold">Add your website URL</p><p className="mt-1 text-sm text-(--secondary-text)">Add your website URL so the team can allow its origin and activate your workspace.</p></div>
      <WorkspaceEditDialog key={`${request.id}-url-banner`} request={request} disabled={cancelling} onBusyChange={onCancelBusyChange} focusUrl bannerAction />
    </div> : null}
    <RequestCard request={request} action={edit} urlAction={!(request.kind === "perps" ? request.appUrl : request.dexUrl) ? <WorkspaceEditDialog key={`${request.id}-url`} request={request} disabled={cancelling} onBusyChange={onCancelBusyChange} focusUrl /> : undefined}>
      {integrating ? <>{apiPrompt}{buildPrompt}</> : <>{buildPrompt}{apiPrompt}<SyncDexPrompt request={request} disabled={cancelling} /></>}
    </RequestCard>

  </>;
}
