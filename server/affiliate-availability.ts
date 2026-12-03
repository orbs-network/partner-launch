import { withTimeout } from "../src/lib/abort-signal.js";
import { API_TIMEOUT_MS } from "../src/config/api-timeout.js";
import { affiliateIdBase, affiliateIdCandidate, validateAffiliateId } from "../src/features/onboarding/affiliate-id.js";
import { validateDexName } from "../src/features/onboarding/dex-identity.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool } from "pg";
import { requestDatabase } from "./request-database.js";
import { allowAttempt } from "./setup-notification.js";
import { validateDexUrl } from "../src/lib/dex-url.js";
import { registryPartnerStatus } from "./partner-registry-status.js";

import { referralCodeStatus } from "./referral-registry.js";
export { referralCodeStatus } from "./referral-registry.js";

const MAX_CANDIDATES = 1000;

export async function isReferralCodeTaken(id: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  return (await referralCodeStatus(id, fetcher)).registered;
}

/** Probe the fixed public API, never the user-supplied URL; compare the exact origin. */
export async function isCorsOriginAllowed(website: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  if (validateDexUrl(website)) throw new Error("Invalid website URL.");
  const origin = new URL(website).origin;
  const response = await fetcher("https://perps-api.orbs.network/api/v1/config", {
    method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET" },
    redirect: "error", cache: "no-store", signal: withTimeout(),
  });
  if (!response.ok) throw new Error("CORS status unavailable.");
  return response.headers.get("access-control-allow-origin") === origin;
}

export async function findAvailableAffiliateId(appName: string, taken: (id: string) => Promise<boolean>, firstSuffix = 0): Promise<string> {
  for (let suffix = firstSuffix; suffix < MAX_CANDIDATES; suffix++) {
    const candidate = affiliateIdCandidate(appName, suffix);
    if (!await taken(candidate)) return candidate;
  }
  throw new Error("No Affiliate ID is available for this app name.");
}

export async function affiliateAvailabilityHandler(request: IncomingMessage, response: ServerResponse, database?: Pool): Promise<void> {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "GET") { response.setHeader("Allow", "GET"); response.writeHead(405).end(); return; }
  const params = new URL(request.url ?? "/", "http://localhost").searchParams;
  const names = params.getAll("name"), ids = params.getAll("id");
  if (ids.length ? ids.length !== 1 || names.length !== 0 || !!validateAffiliateId(ids[0]) : names.length !== 1 || !!validateDexName(names[0])) { response.writeHead(400).end(JSON.stringify({ error: "Enter a valid Affiliate ID." })); return; }
  if (!allowAttempt(request)) { response.writeHead(429).end(JSON.stringify({ error: "Too many attempts. Try again shortly." })); return; }
  try {
    const db = database ?? requestDatabase();
    const deadline = Date.now() + API_TIMEOUT_MS;
    async function taken(id: string) {
      if (Date.now() > deadline) throw new Error("Availability check timed out.");
      const existing = await db.query("SELECT 1 FROM portal_setup_requests WHERE product = 'perps' AND lower(affiliate_id) = lower($1) LIMIT 1", [id]);
      return !!existing.rowCount || await isReferralCodeTaken(id);
    }
    if (ids.length) {
      const affiliateId = ids[0];
      const exists = await taken(affiliateId);
      const alternative = exists && params.get("alternative") === "1"
        ? await findAvailableAffiliateId(affiliateId, taken, 1) : undefined;
      response.writeHead(200).end(JSON.stringify({ affiliateId, exists, alternative }));
      return;
    }
    const affiliateId = await findAvailableAffiliateId(affiliateIdBase(names[0]), taken);
    response.writeHead(200).end(JSON.stringify({ affiliateId }));
  } catch { response.writeHead(503).end(JSON.stringify({ error: "Affiliate ID availability is temporarily unavailable." })); }
}

export async function affiliateStatusHandler(request: IncomingMessage, response: ServerResponse): Promise<void> {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "GET") { response.setHeader("Allow", "GET"); response.writeHead(405).end(); return; }
  const ids = new URL(request.url ?? "/", "http://localhost").searchParams.getAll("id");
  const websites = new URL(request.url ?? "/", "http://localhost").searchParams.getAll("website");
  const modes = new URL(request.url ?? "/", "http://localhost").searchParams.getAll("integration");
  if (ids.length !== 1 || validateAffiliateId(ids[0])) { response.writeHead(400).end(JSON.stringify({ error: "Invalid Affiliate ID." })); return; }
  if (websites.length > 1 || (websites.length && (!websites[0] || validateDexUrl(websites[0])))) { response.writeHead(400).end(JSON.stringify({ error: "Invalid website URL." })); return; }
  if (modes.length > 1 || (modes.length && (modes[0] !== "api" || websites.length))) { response.writeHead(400).end(JSON.stringify({ error: "Invalid integration." })); return; }
  try {
    if (modes[0] === "api") {
      const [result, registry] = await Promise.all([referralCodeStatus(ids[0]), registryPartnerStatus("global")]);
      response.writeHead(200).end(JSON.stringify({ ...result, enabledChainIds: registry.enabledChainIds }));
      return;
    }
    // The origin probe and referral lookup are independent. Only require the probe
    // result for a registered affiliate, preserving the unregistered response.
    const corsCheck = websites[0] ? isCorsOriginAllowed(websites[0]).then(
      allowed => ({ allowed }), error => ({ error }),
    ) : undefined;
    const result = await referralCodeStatus(ids[0]);
    const corsResult = result.registered && corsCheck ? await corsCheck : undefined;
    if (corsResult && "error" in corsResult) throw corsResult.error;
    const corsAllowed = corsResult?.allowed ?? false;
    response.writeHead(200).end(JSON.stringify({ ...result, corsAllowed }));
  }
  catch { response.writeHead(503).end(JSON.stringify({ error: "Affiliate status is temporarily unavailable." })); }
}
