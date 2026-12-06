import { generateSpotAppId } from "../onboarding/spot/app-id";
import type { PendingRequest } from "./request-record";

export function workspacePartnerId(request: PendingRequest): string {
  return request.kind === "spot" ? request.partnerId ?? generateSpotAppId(request.appName) : request.affiliateId ?? request.partnerId;
}

export function workspaceHref(request: PendingRequest, search?: string): string {
  const params = new URLSearchParams(search);
  params.set("id", workspacePartnerId(request));
  params.set("product", request.kind);
  return `/workspaces?${params}`;
}

/** Legacy UUID links remain readable; product distinguishes matching Spot and Perps IDs. */
export function findWorkspace(requests: PendingRequest[], id: string | null, product: string | null): PendingRequest | undefined {
  if (!id) return undefined;
  return requests.find(request => request.id === id) ?? requests.find(request =>
    (!product || request.kind === product) && (request.kind === "spot" ? workspacePartnerId(request) === id : workspacePartnerId(request).toLowerCase() === id.toLowerCase()));
}
