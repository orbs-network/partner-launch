import { portalFetch } from "../../lib/telemetry/portal-fetch.js";
import { withTimeout } from "@/lib/abort-signal";
import { validateAffiliateId } from "./affiliate-id";

/** Availability is advisory until the wallet registers this exact Dex ID. */
async function lookupAffiliateId(id: string, signal: AbortSignal | undefined, includeAlternative: boolean) {
  const params = new URLSearchParams({ id });
  if (includeAlternative) params.set("alternative", "1");
  const response = await portalFetch(`/api/affiliate-availability?${params}`, {
    cache: "no-store", signal: withTimeout(signal),
  });
  if (!response.ok) throw new Error("Couldn’t check Dex IDs. Try again.");
  const data: unknown = await response.json();
  if (!data || typeof data !== "object" || !("affiliateId" in data) || data.affiliateId !== id ||
      validateAffiliateId(id) || !("exists" in data) || typeof data.exists !== "boolean") {
    throw new Error("Invalid Dex ID response.");
  }
  return data;
}

export async function isAffiliateIdTaken(id: string, signal?: AbortSignal) {
  const data = await lookupAffiliateId(id, signal, false);
  return data.exists === true;
}

export async function resolveAffiliateChoice(id: string, signal: AbortSignal) {
  const data = await lookupAffiliateId(id, signal, true);
  if (!data.exists) return { id };
  if (!("alternative" in data) || typeof data.alternative !== "string" || validateAffiliateId(data.alternative) ||
      data.alternative !== data.alternative.toUpperCase() || data.alternative === id.toUpperCase()) {
    throw new Error("Invalid alternative Dex ID.");
  }
  return { id: data.alternative };
}
