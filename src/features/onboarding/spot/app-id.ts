/** Suggested Spot config key; deriving it does not reserve or activate it. */
export function generateSpotAppId(appName: string): string {
  return appName.trim().normalize("NFC").toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean)
    .map((word, index) => index === 0 ? word : word.replace(/^\p{L}/u, first => first.toUpperCase()))
    .join("");
}

/** Leave room for the suffix within the payment/config key's 80-character limit. */
export function spotAppIdCandidate(base: string, suffix: string): string {
  const prefix = base.slice(0, 80 - suffix.length).replace(/[\uD800-\uDBFF]$/, "");
  return prefix + suffix;
}

export function isSpotAppIdCandidate(base: string, value: unknown): value is string {
  if (typeof value !== "string" || !value.length || value.length > 80) return false;
  if (value === spotAppIdCandidate(base, "")) return true;
  // The name itself can end in digits, including digits retained after truncation.
  for (let start = value.length - 1; start >= 0 && /[0-9]/.test(value[start]); start--) {
    const suffix = value.slice(start);
    if (suffix[0] !== "0" && Number.isSafeInteger(Number(suffix)) && value === spotAppIdCandidate(base, suffix)) return true;
  }
  return false;
}

/** Restore display casing for a stored lowercase ID, including a suffix that truncated the base. */
export function originalSpotCandidate(base: string, stored: string | null | undefined) {
  if (!stored) return;
  if (spotAppIdCandidate(base, "").toLowerCase() === stored.toLowerCase()) return spotAppIdCandidate(base, "");
  for (let i = stored.length - 1; i >= 0 && /[0-9]/.test(stored[i]); i--) {
    const suffix = stored.slice(i);
    const candidate = spotAppIdCandidate(base, suffix);
    if (suffix[0] !== "0" && candidate.toLowerCase() === stored.toLowerCase()) return candidate;
  }
}
