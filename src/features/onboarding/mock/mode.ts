// Fix the execution mode for this document so navigation during signing cannot enable a live action.
export const mockMode = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("mock") === "true";

export function withMockMode(path: string) {
  if (!mockMode) return path;
  const url = new URL(path, window.location.origin);
  url.searchParams.set("mock", "true");
  return url.pathname + url.search + url.hash;
}
