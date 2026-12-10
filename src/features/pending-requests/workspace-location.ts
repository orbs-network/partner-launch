import { withMockMode } from "../onboarding/mock/mode";
import { toast } from "sonner";
import { generateSpotAppId } from "../onboarding/spot/app-id";
import { isReviewOnlyPerps, type PendingRequest } from "./request-record";

export function openWorkspaces(id?: string, product?: "perps" | "spot") {
  const href = withMockMode(id && product ? `/workspaces?${new URLSearchParams({ id, product })}` : "/workspaces");
  if (window.location.pathname + window.location.search === href) return;
  const mode = window.history.state?.portalLaunch ? "replaceState" : "pushState";
  window.history[mode](window.location.pathname === "/workspaces" ? window.history.state : { portalFromSetup: true }, "", href);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

/** Each wallet has one workspace per product: launching that product again opens it and says why. */
export function openExistingWorkspace(request: PendingRequest) {
  toast.info(`This wallet already has a ${request.kind === "spot" ? "Spot" : "Perps"} workspace.`, { id: "existing-product-workspace", description: request.appName });
  openWorkspaces(workspacePartnerId(request), request.kind);
}

export function workspacePartnerId(request: PendingRequest): string {
  return request.kind === "spot" ? request.partnerId ?? generateSpotAppId(request.appName) : request.affiliateId ?? request.partnerId;
}

export function workspaceHref(request: PendingRequest, search?: string): string {
  const params = new URLSearchParams(search);
  params.set("id", isReviewOnlyPerps(request) ? request.id : workspacePartnerId(request));
  params.set("product", request.kind);
  return `/workspaces?${params}`;
}

/** Legacy UUID links remain readable; product distinguishes matching Spot and Perps IDs. */
export function findWorkspace(requests: PendingRequest[], id: string | null, product: string | null): PendingRequest | undefined {
  if (!id) return undefined;
  return requests.find(request => request.id === id) ?? requests.find(request =>
    !isReviewOnlyPerps(request) && (!product || request.kind === product) && (request.kind === "spot" ? workspacePartnerId(request) === id : workspacePartnerId(request).toLowerCase() === id.toLowerCase()));
}
