/** Affiliate IDs are case-insensitive and limited to 30 ASCII characters by the Perps API. */
export const MAX_AFFILIATE_ID_LENGTH = 30;

export function validateAffiliateId(value: string): string | undefined {
  if (!/^[a-z0-9][a-z0-9_-]{0,29}$/i.test(value)) return "Use up to 30 letters, numbers, underscores or hyphens, starting with a letter or number.";
}

function normalizeName(appName: string): string {
  return appName.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function affiliateIdBase(appName: string): string {
  return normalizeName(appName).replace(/[^a-z0-9]/g, "").slice(0, MAX_AFFILIATE_ID_LENGTH).toUpperCase();
}

export function affiliateIdCandidate(appName: string, suffix: number): string {
  if (!Number.isSafeInteger(suffix) || suffix < 0) throw new Error("Invalid Affiliate ID suffix.");
  const base = validateAffiliateId(appName) ? affiliateIdBase(appName) : appName.toUpperCase();
  if (!base) throw new Error("Include a Latin letter or number in the app name.");
  const tail = suffix ? String(suffix) : "";
  if (tail.length >= MAX_AFFILIATE_ID_LENGTH) throw new Error("Affiliate ID suffix is too long.");
  return `${base.slice(0, MAX_AFFILIATE_ID_LENGTH - tail.length).replace(/_+$/g, "")}${tail}`;
}

export function isAffiliateIdForName(appName: string, id: string): boolean {
  if (validateAffiliateId(id)) return false;
  const upper = id.toUpperCase();
  if (matchesGeneratedId(affiliateIdBase(appName), upper)) return true;
  // Drafts generated before separators were removed can contain underscores.
  const legacyBase = normalizeName(appName).replace(/[^a-z0-9]+/g, "_").replace(/^_+/, "")
    .slice(0, MAX_AFFILIATE_ID_LENGTH).replace(/_+$/, "").toUpperCase();
  return matchesGeneratedId(legacyBase, upper);
}

function matchesGeneratedId(base: string, upper: string): boolean {
  if (!base) return false;
  if (upper === base) return true;
  for (let length = 1; length <= 3; length++) {
    const tail = upper.slice(-length);
    if (/^[1-9]\d*$/.test(tail) && affiliateIdCandidate(base, Number(tail)) === upper) return true;
  }
  // Recognize numbered IDs from older drafts as well.
  const legacy = /_(\d{1,3})$/.exec(upper);
  return !!legacy && upper === base.slice(0, MAX_AFFILIATE_ID_LENGTH - legacy[0].length).replace(/_+$/g, "") + legacy[0];
}
