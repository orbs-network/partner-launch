import { ArrowLeftRight, CircleAlert, CircleCheck, LoaderCircle, Rocket } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { Skeleton } from "@/components/ui/skeleton";
import { navigateWithinApp } from "@/hooks/useSearchLocation";
import { useRegistryStatus } from "./useRegistryStatus";
import { useSpotConfigStatus } from "./useSpotConfigStatus";
import { workspaceHref } from "./workspace-location";
import type { PendingRequest } from "./request-record";

export function WorkspacePreviewRow({ request, search, disabled, menu, visible, onSelect }: {
  request: PendingRequest; search?: string; disabled: boolean; menu: boolean; visible: boolean; onSelect: () => void;
}) {
  const registry = useRegistryStatus(visible && request.kind === "perps" ? request : undefined);
  const spot = useSpotConfigStatus(visible && request.kind === "spot" ? request : undefined);
  const active = request.kind === "perps" ? registry.ready && !registry.isError : spot.ready && !spot.isError;
  const config = request.kind === "perps" ? registry : spot;
  const checking = config.eligible && !config.data && !config.isError;
  const unavailable = config.eligible && config.isError;
  const approved = request.kind === "perps" && request.affiliateId ? registry.approved : request.status === "ready" || request.status === "approved";
  const label = active ? "Active" : approved ? "Approved" : "Pending";
  const ProductIcon = request.kind === "spot" ? ArrowLeftRight : Rocket;
  const link = <a href={workspaceHref(request, search)} aria-disabled={disabled || undefined} onClick={event => {
    if (disabled) { event.preventDefault(); return; }
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    onSelect(); navigateWithinApp(event);
  }} className="flex min-h-11 min-w-0 items-center gap-3 rounded-[10px] px-3 py-2.5 hover:bg-(--control-hover) focus-visible:bg-(--control-hover) data-[highlighted]:bg-(--control-hover) [&>*]:pointer-events-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-(--focus-ring) aria-disabled:opacity-50">
    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-(--primary-soft) text-(--link)"><ProductIcon size={16} aria-hidden="true" /></span>
    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-(--text)">{request.appName}</span><span className="mt-0.5 block text-xs text-(--muted)">{request.kind === "spot" ? "Spot" : "Perps"}</span></span>
    {checking ? <span role="status" aria-label="Checking workspace status"><Skeleton className="h-3 w-16" /></span> : <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-(--link)">{unavailable ? <CircleAlert size={14} aria-hidden="true" /> : label === "Pending" ? <LoaderCircle size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <CircleCheck size={14} aria-hidden="true" />}{unavailable ? "Status unavailable" : label}</span>}
  </a>;
  return <li role={menu ? "none" : undefined}>{menu ? <DropdownMenu.Item asChild>{link}</DropdownMenu.Item> : link}</li>;
}
