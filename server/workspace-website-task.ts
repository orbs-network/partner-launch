/** CORS matches a website's origin, including any non-default port. */
export function websiteCorsTask(website: string, previous?: unknown): string | undefined {
  if (!website) return;
  const origin = new URL(website).origin;
  if (typeof previous === "string" && URL.canParse(previous) && new URL(previous).origin === origin) return;
  return `Task: Add ${origin} to the Perps API CORS allowlist and verify that the API accepts requests from this origin.`;
}
