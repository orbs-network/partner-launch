import { withMockMode } from "./mock/mode.js";
import { hasNonSubpartnerReferral } from "./affiliate-id.js";

function referralDebugEnabled(search: string): boolean {
  const values = new URLSearchParams(search).getAll("debug");
  return process.env.NODE_ENV === "development" && values.length === 1 && values[0] === "true";
}

export function blocksPerpsWorkspace(code: string | null | undefined, search: string): boolean {
  return hasNonSubpartnerReferral(code) && !referralDebugEnabled(search);
}

/** Carry the opt-in through setup navigation and the Perps submission request. */
export function withReferralDebug(path: string): string {
  const search = window.location.search;
  const url = new URL(path, window.location.origin);
  if (referralDebugEnabled(search)) url.searchParams.set("debug", "true");
  if (new URLSearchParams(search).get("skip-tg") === "true") url.searchParams.set("skip-tg", "true");
  return withMockMode(url.pathname + url.search + url.hash);
}
