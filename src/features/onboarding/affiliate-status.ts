import { withTimeout } from "../../lib/abort-signal.js";
export interface AffiliateStatus { registered: boolean; active: boolean }

/** Activation requires both registration and the website's CORS origin. */
export async function fetchAffiliateStatus(affiliateId: string, website?: string, signal?: AbortSignal): Promise<AffiliateStatus> {
  const params = new URLSearchParams({ id: affiliateId });
  if (website) params.set("website", website);
  const response = await fetch(`/api/affiliate-status?${params}`, { signal: withTimeout(signal), cache: "no-store" });
  if (!response.ok) throw new Error("Affiliate status unavailable");
  const result: unknown = await response.json();
  if (!result || typeof result !== "object" || !("registered" in result) || typeof result.registered !== "boolean" || !("corsAllowed" in result) || typeof result.corsAllowed !== "boolean") throw new Error("Invalid affiliate status");
  return { registered: result.registered, active: result.registered && result.corsAllowed };
}
/** Server-side API integrations need a registered affiliate and an enabled global network. */
export async function fetchApiAffiliateStatus(affiliateId: string, chainIds: number[], signal?: AbortSignal): Promise<AffiliateStatus> {
  const response = await fetch(`/api/affiliate-status?${new URLSearchParams({ id: affiliateId, integration: "api" })}`, { signal: withTimeout(signal), cache: "no-store" });
  if (!response.ok) throw new Error("Affiliate status unavailable");
  const result: unknown = await response.json();
  if (!result || typeof result !== "object" || !("registered" in result) || typeof result.registered !== "boolean" ||
    !("enabledChainIds" in result) || !Array.isArray(result.enabledChainIds) || !result.enabledChainIds.every(id => Number.isSafeInteger(id) && id > 0)) throw new Error("Invalid affiliate status");
  return { registered: result.registered, active: result.registered && chainIds.length > 0 && chainIds.every(id => (result.enabledChainIds as number[]).includes(id)) };
}
