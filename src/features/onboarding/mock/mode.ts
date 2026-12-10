import { mockMode } from "../../../lib/mock-mode.js";
export { mockMode };

export function withMockMode(path: string) {
  if (!mockMode) return path;
  const url = new URL(path, window.location.origin);
  url.searchParams.set("mock", "true");
  return url.pathname + url.search + url.hash;
}
