export interface AffiliateStatus { approved: boolean; active: boolean }

/** Activation requires both registration and the website's CORS origin. */
export async function fetchAffiliateStatus(affiliateId: string, website?: string, signal?: AbortSignal): Promise<AffiliateStatus> {
  const params = new URLSearchParams({ id: affiliateId });
  if (website) params.set("website", website);
  const response = await fetch(`/api/affiliate-status?${params}`, { signal, cache: "no-store" });
  if (!response.ok) throw new Error("Affiliate status unavailable");
  const result: unknown = await response.json();
  if (!result || typeof result !== "object" || !("registered" in result) || typeof result.registered !== "boolean" || !("corsAllowed" in result) || typeof result.corsAllowed !== "boolean") throw new Error("Invalid affiliate status");
  const approved = result.registered;
  return { approved, active: approved && result.corsAllowed };
}
