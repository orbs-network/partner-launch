import { portalFetch } from "../../lib/telemetry/portal-fetch.js";
import { withTimeout } from "../../lib/abort-signal.js";

export interface AffiliateStatus { registered: boolean; active: boolean; accessUnavailable?: boolean }

async function readStatus(affiliateId: string, filters: Record<string, string>, chainId?: number, signal?: AbortSignal, owner?: string) {
  const params = new URLSearchParams({ id: affiliateId, ...filters });
  if (chainId !== undefined) params.set("chainId", String(chainId));
  const response = await portalFetch(`/api/perps-status?${params}`, { signal: withTimeout(signal), cache: "no-store" });
  if (!response.ok) throw new Error("Affiliate status unavailable");
  const result = await response.json();
  if (!result || typeof result.registered !== "boolean") throw new Error("Invalid affiliate status");
  if (owner && result.registered && (typeof result.creatorAddress !== "string" || result.creatorAddress.toLowerCase() !== owner.toLowerCase()))
    throw new Error("Couldn’t confirm that this wallet owns the Dex ID. Try again.");
  return result as { registered: boolean; corsAllowed?: unknown; enabledChainIds?: unknown };
}

export async function fetchAffiliateStatus(affiliateId: string, website?: string, signal?: AbortSignal, chainId?: number, owner?: string): Promise<AffiliateStatus> {
  const { registered, corsAllowed } = await readStatus(affiliateId, website ? { website } : {}, chainId, signal, owner);
  if (registered && corsAllowed === null) return { registered, active: false, accessUnavailable: true };
  if (typeof corsAllowed !== "boolean") throw new Error("Invalid website status");
  return { registered, active: registered && !!website && corsAllowed };
}

export async function fetchApiAffiliateStatus(affiliateId: string, chainIds: number[], signal?: AbortSignal, owner?: string): Promise<AffiliateStatus> {
  const { registered, enabledChainIds } = await readStatus(affiliateId, { integration: "api" }, chainIds.length === 1 ? chainIds[0] : undefined, signal, owner);
  if (registered && enabledChainIds === null) return { registered, active: false, accessUnavailable: true };
  if (!Array.isArray(enabledChainIds) || !enabledChainIds.every(id => Number.isSafeInteger(id) && id > 0)) throw new Error("Invalid network status");
  return { registered, active: registered && chainIds.length > 0 && chainIds.every(id => enabledChainIds.includes(id)) };
}
