import { startOperation } from "./analytics.js";

// Only application-owned callers use this transport. Never inspect a request body,
// response body, authorization header, query string, or dynamic path segment.
const routes = new Set([
  "admin-requests", "affiliate-availability", "analytics-access", "analytics-stats", "cancel-partnership",
  "chain-collateral", "current-token-interest", "dex-changes", "partner-registry-status", "perps-account-balance",
  "perps-affiliate-analytics", "perps-app-url", "perps-deposit-target", "perps-deposits", "perps-referral",
  "perps-status", "perps-submit", "perps-trader-metrics", "renew-registration", "request-status", "session-logout",
  "spot-app-id-status", "spot-cancel", "spot-payment", "spot-status", "spot-submit", "wallet-requests",
  "website-status", "workspace-edit", "workspace-recovery",
]);

function operationName(input: RequestInfo | URL) {
  const url = new URL(input instanceof Request ? input.url : input, window.location.origin);
  if (url.origin === window.location.origin && url.pathname.startsWith("/api/")) {
    const route = url.pathname.slice(5);
    return routes.has(route) ? route : undefined;
  }
  if (url.origin === "https://api.bi.orbs.network") return "perps-metrics";
  if (url.origin === "https://order-sink-v2.orbs.network") return "spot-metrics";
}

export const portalFetch: typeof fetch = async (input, init) => {
  const name = typeof window === "undefined" ? undefined : operationName(input);
  if (!name) return fetch(input, init);
  const httpMethod = init?.method ?? (input instanceof Request ? input.method : "GET");
  const op = startOperation(name, "api", { httpMethod });
  try {
    const response = await fetch(input, init);
    if (response.ok) op.success({ httpStatus: response.status });
    else op.failure(undefined, { httpStatus: response.status, reason: "http-error" });
    return response;
  } catch (error) {
    op.failure(error);
    throw error;
  }
};
