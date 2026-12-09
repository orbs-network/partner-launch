export const MAX_DEX_URL_LENGTH = 2048;

/** Add https:// to a bare domain such as "my-app.com"; leaves anything else for validation to explain. */
export function withUrlScheme(value: string): string {
  const url = value.trim();
  return url && !/^[a-z][a-z\d+.-]*:/i.test(url) && /^[^\s/]+\.[^\s/]+(?:\/\S*)?$/.test(url) ? `https://${url}` : value;
}

/** Read historical workspace URLs, which could use HTTP. */
export function isStoredDexUrl(value: string): boolean {
  const url = value.trim();
  if (!url) return true;
  if (url.length > MAX_DEX_URL_LENGTH || !/^https?:\/\//i.test(url) || /\s/.test(url) ||
    Array.from(url).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) return false;
  try {
    const parsed = new URL(url);
    return !!parsed.hostname && !parsed.username && !parsed.password;
  } catch { return false; }
}

export function validateDexUrl(value: string, required = false): string | undefined {
  if (!value) return required ? "Enter a website URL starting with https://." : undefined;
  if (value.length > MAX_DEX_URL_LENGTH) return "Keep your DEX URL to 2,048 characters or fewer.";
  // A second scheme before the query (https://https://x.com, or a URL pasted twice) parses as an empty port and
  // would store the wrong website origin.
  if (value !== value.trim() || !/^https:\/\/[^/\\?#]/i.test(value) || value.includes("\\") ||
    /^https:\/\/[^?#]*:\/\//i.test(value) || !isStoredDexUrl(value)) {
    return "Enter a valid DEX URL starting with https://.";
  }
}
