import { portalFetch } from "../../lib/telemetry/portal-fetch.js";
import { skipToken, useQuery } from "@tanstack/react-query";
import { withTimeout } from "@/lib/abort-signal";
import { activationOptions } from "../onboarding/activation-query";
import type { WorkspaceStatus } from "./WorkspaceStatusBadge";
import type { PerpsRequest } from "./request-record";

export type WebsiteApproval = "checking" | "approved" | "pending" | "unavailable";

async function checkOrigin(origin: string, signal: AbortSignal): Promise<boolean> {
  const response = await portalFetch(`/api/website-status?${new URLSearchParams({ origin })}`, { signal: withTimeout(signal), cache: "no-store" });
  if (!response.ok) throw new Error("Website approval could not be checked.");
  const data = await response.json();
  if (typeof data?.allowed !== "boolean") throw new Error("Invalid website status.");
  return data.allowed;
}

export function useRegistryStatus(request: Pick<PerpsRequest, "partnerId" | "affiliateId" | "integrationMode" | "appUrl" | "chainIds" | "notification" | "notificationSkipped" | "ownerWallets"> | undefined, visible = true) {
  const eligible = request?.notification === "telegram" || request?.notificationSkipped === true;
  const origin = request?.integrationMode !== "api" && request?.appUrl ? new URL(request.appUrl).origin : undefined;
  // Registration and website approval can arrive in either order.
  const query = useQuery({
    ...activationOptions(eligible ? { ...request, appUrl: undefined, owner: request.ownerWallets?.[0] } : {}),
    // A closed preview loads each missing status once. Opening it resumes normal refreshes.
    enabled: q => eligible && (visible || q.state.status === "pending"),
  });
  const website = useQuery({
    queryKey: ["perps-website-approval", origin],
    enabled: q => !!origin && eligible && (visible || q.state.status === "pending"),
    queryFn: origin ? ({ signal }) => checkOrigin(origin, signal) : skipToken,
    staleTime: 20_000,
    retry: 1,
    refetchInterval: origin ? q => q.state.data === true && !q.state.error ? 300_000 : 60_000 : false,
  });
  const websiteApproval: WebsiteApproval | undefined = !origin ? undefined : website.isError ? "unavailable"
    : website.isPending ? "checking" : website.data ? "approved" : "pending";
  let status = query.data;
  if (status === "registered" && origin) {
    if (websiteApproval === "approved") status = "active";
    if (websiteApproval === "unavailable") status = "access-unavailable";
  }
  const ready = eligible && status === "active";
  const workspaceStatus: WorkspaceStatus = !eligible ? "pending"
    : query.isError || status === "access-unavailable" || websiteApproval === "unavailable" ? "error"
    : query.isPending || websiteApproval === "checking" ? "checking"
    : ready && (request.integrationMode === "api" || websiteApproval === "approved") ? "ready" : "pending";
  return { ...query, data: status, ready, eligible, websiteApproval, workspaceStatus };
}
