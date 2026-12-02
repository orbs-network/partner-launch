/** Referral codes are case-insensitive and limited to 30 ASCII characters by the Perps API. */
export const MAX_AFFILIATE_ID_LENGTH = 30;

export function validateAffiliateId(value: string): string | undefined {
  if (!/^[a-z0-9][a-z0-9_-]{0,29}$/.test(value)) return "Use up to 30 lowercase letters, numbers, underscores or hyphens, starting with a letter or number.";
}

export function affiliateIdBase(appName: string): string {
  return appName.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "")
    .slice(0, MAX_AFFILIATE_ID_LENGTH).replace(/_+$/g, "");
}

export function affiliateIdCandidate(appName: string, suffix: number): string {
  if (!Number.isSafeInteger(suffix) || suffix < 0) throw new Error("Invalid affiliate ID suffix.");
  const base = affiliateIdBase(appName);
  if (!base) throw new Error("Include a Latin letter or number in the app name.");
  const tail = suffix ? `_${suffix}` : "";
  if (tail.length >= MAX_AFFILIATE_ID_LENGTH) throw new Error("Affiliate ID suffix is too long.");
  return `${base.slice(0, MAX_AFFILIATE_ID_LENGTH - tail.length).replace(/_+$/g, "")}${tail}`;
}

export function isAffiliateIdForName(appName: string, id: string): boolean {
  if (validateAffiliateId(id)) return false;
  for (let suffix = 0; suffix < 1000; suffix++) if (affiliateIdCandidate(appName, suffix) === id) return true;
  return false;
}
