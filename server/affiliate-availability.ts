import { affiliateIdCandidate, validateAffiliateId } from "../src/features/onboarding/affiliate-id.js";
import { validateDexName } from "../src/features/onboarding/dex-identity.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool } from "pg";
import { requestDatabase } from "./request-database.js";
import { allowAttempt } from "./setup-notification.js";
import { validateDexUrl } from "../src/lib/dex-url.js";
import { registryPartnerStatus } from "./partner-registry-status.js";

const REFERRAL_API = "https://perps-api.orbs.network/api/v1/referrals/check/";
const MAX_CANDIDATES = 1000;

/** A lookup is advisory; only referral creation can reserve a code in the Perps service. */
export async function referralCodeStatus(id: string, fetcher: typeof fetch = fetch): Promise<{ registered: boolean; creatorAddress?: string }> {
  if (!/^[a-z0-9_-]{1,30}$/.test(id)) throw new Error("Invalid affiliate ID.");
  const url = new URL(`${REFERRAL_API}${encodeURIComponent(id.toUpperCase())}`);
  url.searchParams.set("partnerId", "global");
  const response = await fetcher(url, { headers: { Accept: "application/json" }, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error("Affiliate ID availability is temporarily unavailable.");
  const text = await response.text();
  if (text.length > 16_384) throw new Error("Invalid referral service response.");
  const data: unknown = JSON.parse(text);
  if (!data || typeof data !== "object" || Array.isArray(data) || !("valid" in data) || typeof data.valid !== "boolean" ||
      !("code" in data) || data.code !== id.toUpperCase() || !("partnerId" in data) || data.partnerId !== "global")
    throw new Error("Invalid referral service response.");
  if (data.valid && (!("creatorAddress" in data) || typeof data.creatorAddress !== "string" || !/^0x[0-9a-f]{40}$/i.test(data.creatorAddress))) throw new Error("Invalid referral service response.");
  return { registered: data.valid, ...(data.valid && "creatorAddress" in data && typeof data.creatorAddress === "string" ? { creatorAddress: data.creatorAddress } : {}) };
}

export async function isReferralCodeTaken(id: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  return (await referralCodeStatus(id, fetcher)).registered;
}

/** Probe the fixed public API, never the user-supplied URL; compare the exact origin. */
export async function isCorsOriginAllowed(website: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  if (validateDexUrl(website)) throw new Error("Invalid website URL.");
  const origin = new URL(website).origin;
  const response = await fetcher("https://perps-api.orbs.network/api/v1/config", {
    method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET" },
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error("CORS status unavailable.");
  return response.headers.get("access-control-allow-origin") === origin;
}

export async function findAvailableAffiliateId(appName: string, taken: (id: string) => Promise<boolean>): Promise<string> {
  for (let suffix = 0; suffix < MAX_CANDIDATES; suffix++) {
    const candidate = affiliateIdCandidate(appName, suffix);
    if (!await taken(candidate)) return candidate;
  }
  throw new Error("No affiliate ID is available for this app name.");
}

export async function affiliateAvailabilityHandler(request: IncomingMessage, response: ServerResponse, database?: Pool): Promise<void> {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "GET") { response.setHeader("Allow", "GET"); response.writeHead(405).end(); return; }
  const params = new URL(request.url ?? "/", "http://localhost").searchParams;
  const names = params.getAll("name"), ids = params.getAll("id");
  if (ids.length ? ids.length !== 1 || names.length !== 0 || !!validateAffiliateId(ids[0]) : names.length !== 1 || !!validateDexName(names[0])) { response.writeHead(400).end(JSON.stringify({ error: "Enter a valid affiliate ID." })); return; }
  if (!allowAttempt(request)) { response.writeHead(429).end(JSON.stringify({ error: "Too many attempts. Try again shortly." })); return; }
  try {
    const db = database ?? requestDatabase();
    if (ids.length) {
      const affiliateId = ids[0];
      const existing = await db.query("SELECT 1 FROM portal_setup_requests WHERE product = 'perps' AND lower(affiliate_id) = lower($1) LIMIT 1", [affiliateId]);
      const exists = !!existing.rowCount || await isReferralCodeTaken(affiliateId);
      response.writeHead(200).end(JSON.stringify({ affiliateId, exists }));
      return;
    }
    const deadline = Date.now() + 10_000;
    const affiliateId = await findAvailableAffiliateId(names[0], async id => {
      if (Date.now() > deadline) throw new Error("Availability check timed out.");
      const existing = await db.query("SELECT 1 FROM portal_setup_requests WHERE product = 'perps' AND lower(affiliate_id) = lower($1) LIMIT 1", [id]);
      return !!existing.rowCount || await isReferralCodeTaken(id);
    });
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
  if (ids.length !== 1 || !/^[a-z0-9][a-z0-9_-]{0,29}$/.test(ids[0])) { response.writeHead(400).end(JSON.stringify({ error: "Invalid affiliate ID." })); return; }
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
