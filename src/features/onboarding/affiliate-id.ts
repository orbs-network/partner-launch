export const MAX_AFFILIATE_ID_LENGTH = 30;
const uuidV4 = /^(?:[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}|[\da-f]{12}4[\da-f]{3}[89ab][\da-f]{15})$/i;
export function isUuidV4(value: string): boolean { return uuidV4.test(value); }

/** Use the first 30 hex digits of a UUID v4 to fit the Perps referral contract. */
export function generateDexId(uuid: string = crypto.randomUUID()): string {
  if (!isUuidV4(uuid)) throw new Error("Invalid generated UUID.");
  return uuid.replaceAll("-", "").slice(0, MAX_AFFILIATE_ID_LENGTH).toUpperCase();
}

export function isGeneratedDexId(value: string): boolean {
  return /^[\da-f]{12}4[\da-f]{3}[89ab][\da-f]{13}$/i.test(value);
}

export function isReferralCode(value: string): boolean {
  return value.length <= MAX_AFFILIATE_ID_LENGTH && /^[a-z0-9_-]+$/i.test(value);
}

/** Portal subpartners can reuse their SP- code. Other referrals belong to a separate signup. */
export function hasNonSubpartnerReferral(code: string | null | undefined): boolean {
  return !!code && !code.toUpperCase().startsWith("SP-");
}

export const existingReferralMessage = "This wallet already has a referral code. Connect a different wallet to launch perpetuals.";

export function validateAffiliateId(value: string): string | undefined {
  if (value.length > MAX_AFFILIATE_ID_LENGTH) return `DEX IDs can have up to ${MAX_AFFILIATE_ID_LENGTH} characters.`;
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(value)) return "Enter a valid Dex ID.";
}

/** Previously saved IDs are read verbatim, including UUIDs from older portal versions. */
export function isStoredAffiliateId(value: string): boolean {
  return !validateAffiliateId(value) || isUuidV4(value);
}

function normalizeName(appName: string): string {
  return appName.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function affiliateIdBase(appName: string): string {
  return normalizeName(appName).replace(/[^a-z0-9]/g, "").slice(0, MAX_AFFILIATE_ID_LENGTH).toUpperCase();
}

export function affiliateIdCandidate(appName: string, suffix: number): string {
  if (!Number.isSafeInteger(suffix) || suffix < 0) throw new Error("Invalid Dex ID suffix.");
  const base = validateAffiliateId(appName) ? affiliateIdBase(appName) : appName.toUpperCase();
  if (!base) throw new Error("Include a Latin letter or number in the app name.");
  const tail = suffix ? String(suffix) : "";
  if (tail.length >= MAX_AFFILIATE_ID_LENGTH) throw new Error("Dex ID suffix is too long.");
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
