import { withTimeout } from "@/lib/abort-signal";
import { validateAffiliateId } from "./affiliate-id";

/** Availability is advisory until the wallet registers this exact Affiliate ID. */
async function lookupAffiliateId(id: string, signal: AbortSignal, includeAlternative: boolean) {
  const params = new URLSearchParams({ id });
  if (includeAlternative) params.set("alternative", "1");
  const response = await fetch(`/api/affiliate-availability?${params}`, {
    cache: "no-store", signal: withTimeout(signal),
  });
  if (!response.ok) throw new Error("Couldn’t check Affiliate IDs. Try again.");
  const data: unknown = await response.json();
  if (!data || typeof data !== "object" || !("affiliateId" in data) || data.affiliateId !== id ||
      validateAffiliateId(id) || !("exists" in data) || typeof data.exists !== "boolean") {
    throw new Error("Invalid Affiliate ID response.");
  }
  return data;
}

export async function isAffiliateIdTaken(id: string, signal: AbortSignal) {
  const data = await lookupAffiliateId(id, signal, false);
  return data.exists === true;
}

export async function resolveAffiliateChoice(id: string, signal: AbortSignal) {
  const data = await lookupAffiliateId(id, signal, true);
  if (!data.exists) return { id };
  if (!("alternative" in data) || typeof data.alternative !== "string" || validateAffiliateId(data.alternative) ||
      data.alternative !== data.alternative.toUpperCase() || data.alternative === id.toUpperCase()) {
    throw new Error("Invalid alternative Affiliate ID.");
  }
  return { id: data.alternative };
}
