import { ArrowLeftRight, Rocket } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { navigateWithinApp } from "@/hooks/useSearchLocation";
import { useRegistryStatus } from "./useRegistryStatus";
import { useSpotConfigStatus } from "./useSpotConfigStatus";
import { workspaceHref } from "./workspace-location";
import type { PendingRequest, PerpsRequest, SpotRequest } from "./request-record";
import { WorkspaceStatusBadge } from "./WorkspaceStatusBadge";

export function WorkspacePreviewRow({ request, search, disabled, menu, visible, onSelect }: {
  request: PendingRequest; search?: string; disabled: boolean; menu: boolean; visible: boolean; onSelect: () => void;
}) {
  const ProductIcon = request.kind === "spot" ? ArrowLeftRight : Rocket;
  const link = <a href={workspaceHref(request, search)} aria-disabled={disabled || undefined} onClick={event => {
    if (disabled) { event.preventDefault(); return; }
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    onSelect(); navigateWithinApp(event);
  }} className="flex min-h-11 min-w-0 items-center gap-3 rounded-[10px] px-3 py-2.5 hover:bg-(--control-hover) focus-visible:bg-(--control-hover) data-[highlighted]:bg-(--control-hover) [&>*]:pointer-events-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-(--focus-ring) aria-disabled:opacity-50">
    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-(--primary-soft) text-(--link)"><ProductIcon size={16} aria-hidden="true" /></span>
    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-(--text)">{request.appName}</span><span className="mt-0.5 block text-xs text-(--muted)">{request.kind === "spot" ? "Spot" : "Perps"}</span></span>
    {request.kind === "spot" ? <SpotPreviewStatus request={request} visible={visible} /> : request.reviewOnly ? <WorkspaceStatusBadge status="review-pending" /> : <PerpsPreviewStatus request={request} visible={visible} />}
  </a>;
  return <li role={menu ? "none" : undefined}>{menu ? <DropdownMenu.Item asChild>{link}</DropdownMenu.Item> : link}</li>;
}

function PerpsPreviewStatus({ request, visible }: { request: PerpsRequest; visible: boolean }) {
  const { workspaceStatus } = useRegistryStatus(request, visible);
  return <WorkspaceStatusBadge status={workspaceStatus} />;
}

function SpotPreviewStatus({ request, visible }: { request: SpotRequest; visible: boolean }) {
  const config = useSpotConfigStatus(request, visible);
  if (config.eligible && !config.data && !config.isError) return <WorkspaceStatusBadge status="checking" />;
  const status = config.eligible && config.isError ? "error" : config.ready ? "ready" : request.status === "approved" ? "approved" : "pending";
  return <WorkspaceStatusBadge status={status} />;
}
