import { WorkspaceStatusBadge } from "../pending-requests/WorkspaceStatusBadge";
import { Skeleton } from "@/components/ui/skeleton";
import { validateDexUrl } from "@/lib/dex-url";
import { useRegistryStatus } from "../pending-requests/useRegistryStatus";
import { useSpotConfigStatus } from "../pending-requests/useSpotConfigStatus";
import type { AdminWorkspace } from "./admin-workspace";

function Status({ label }: { label: string }) {
  return <span className={label === "Active" ? "font-medium text-(--link)" : "text-(--secondary-text)"}>{label}</span>;
}
function Checking() {
  return <span role="status" aria-label="Checking trading status"><Skeleton className="inline-block h-3 w-16" /></span>;
}
function SpotStatus({ workspace }: { workspace: AdminWorkspace }) {
  const config = useSpotConfigStatus({ appName: workspace.name, partnerId: workspace.partnerId ?? undefined, notification: "telegram", status: workspace.status === "approved" ? "approved" : "pending" });
  if (!config.eligible || config.isError) return <Status label="Unavailable" />;
  if (config.isPending) return <Checking />;
  return config.ready ? <Status label="Active" /> : <WorkspaceStatusBadge status="pending" label={workspace.status === "pending" ? "Awaiting review" : "Awaiting configuration"} />;
}
function PerpsStatus({ workspace }: { workspace: AdminWorkspace }) {
  const invalidSite = !!workspace.website && !!validateDexUrl(workspace.website);
  const api = workspace.integration === "api";
  const registry = useRegistryStatus({
    partnerId: workspace.affiliateId ? "global" : workspace.partnerId ?? "",
    affiliateId: workspace.affiliateId ?? undefined, notification: "telegram",
    ownerWallets: workspace.owner ? [workspace.owner] : [], chainIds: workspace.chainIds ?? [],
    integrationMode: api ? "api" : "ui", appUrl: invalidSite ? undefined : workspace.website || undefined,
  });
  if (!(workspace.affiliateId || workspace.partnerId) || registry.isError || registry.data === "access-unavailable") return <Status label="Unavailable" />;
  if (registry.isPending) return <Checking />;
  if (registry.data === "active") return <Status label="Active" />;
  if (registry.data === "pending") return <WorkspaceStatusBadge status="pending" label="Dex ID pending" />;
  if (registry.data === "registered" && !api) {
    if (invalidSite) return <Status label="Invalid website URL" />;
    if (!workspace.website) return <Status label="Website URL needed" />;
    if (registry.websiteApproval === "checking") return <Checking />;
    return <WorkspaceStatusBadge status="pending" label="Website approval pending" />;
  }
  return <WorkspaceStatusBadge status="pending" label="Awaiting activation" />;
}
export function AdminTradingStatus({ workspace }: { workspace: AdminWorkspace }) {
  if (workspace.reviewOnly) return <WorkspaceStatusBadge status="pending" label="Awaiting review" />;
  if (workspace.status === "cancelled") return <Status label="—" />;
  return workspace.product === "spot" ? <SpotStatus workspace={workspace} /> : <PerpsStatus workspace={workspace} />;
}
