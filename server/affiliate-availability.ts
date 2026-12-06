import { withTimeout } from "../src/lib/abort-signal.js";
import { chainById } from "../src/config/supported-chains.js";
import { validateDexUrl } from "../src/lib/dex-url.js";
import { API_TIMEOUT_MS } from "../src/config/api-timeout.js";
import { affiliateIdBase, affiliateIdCandidate, generateDexId, isGeneratedDexId, validateAffiliateId } from "../src/features/onboarding/affiliate-id.js";
import { randomUUID } from "node:crypto";
import { validateDexName } from "../src/features/onboarding/dex-identity.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool } from "pg";
import { requestDatabase } from "./request-database.js";
import { allowAttempt } from "./setup-notification.js";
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
  if (response.status === 403) return false;
  if (!response.ok) throw new Error("CORS status unavailable.");
  return response.headers.get("access-control-allow-origin") === origin;
}

export async function findAvailableAffiliateId(appName: string, taken: (id: string) => Promise<boolean>, firstSuffix = 0): Promise<string> {
  for (let suffix = firstSuffix; suffix < MAX_CANDIDATES; suffix++) {
    const candidate = affiliateIdCandidate(appName, suffix);
    if (!await taken(candidate)) return candidate;
  }
  throw new Error("No Dex ID is available for this app name.");
}

export async function findAvailableUuid(taken: (id: string) => Promise<boolean>, generate: () => string = randomUUID): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = generateDexId(generate());
    if (!await taken(id)) return id;
  }
  throw new Error("No Dex ID is available. Try again.");
}

export async function affiliateAvailabilityHandler(request: IncomingMessage, response: ServerResponse, database?: Pool): Promise<void> {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "GET") { response.setHeader("Allow", "GET"); response.writeHead(405).end(); return; }
  const params = new URL(request.url ?? "/", "http://localhost").searchParams;
  const names = params.getAll("name"), ids = params.getAll("id");
  if (ids.length ? ids.length !== 1 || names.length !== 0 || !!validateAffiliateId(ids[0]) : names.length !== 1 || !!validateDexName(names[0])) { response.writeHead(400).end(JSON.stringify({ error: "Enter a valid Dex ID." })); return; }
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
        ? isGeneratedDexId(affiliateId) ? await findAvailableUuid(taken) : await findAvailableAffiliateId(affiliateId, taken, 1) : undefined;
      response.writeHead(200).end(JSON.stringify({ affiliateId, exists, alternative }));
      return;
    }
    const affiliateId = await findAvailableAffiliateId(affiliateIdBase(names[0]), taken);
    response.writeHead(200).end(JSON.stringify({ affiliateId }));
  } catch { response.writeHead(503).end(JSON.stringify({ error: "Dex ID availability is temporarily unavailable." })); }
}

export async function affiliateStatusHandler(request: IncomingMessage, response: ServerResponse): Promise<void> {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "GET") { response.setHeader("Allow", "GET"); response.writeHead(405).end(); return; }
  const params = new URL(request.url ?? "/", "http://localhost").searchParams;
  const ids = params.getAll("id"), websites = params.getAll("website"), modes = params.getAll("integration");
  const chains = params.getAll("chainId");
  const chainId = chains.length ? Number(chains[0]) : undefined;
  if (chains.length && (chains.length !== 1 || !/^[1-9]\d*$/.test(chains[0]) || !chainById(chainId ?? 0))) { response.writeHead(400).end(JSON.stringify({ error: "Invalid network." })); return; }
  if (ids.length !== 1 || validateAffiliateId(ids[0])) { response.writeHead(400).end(JSON.stringify({ error: "Invalid Dex ID." })); return; }
  if (websites.length > 1 || (websites.length && (!websites[0] || validateDexUrl(websites[0])))) { response.writeHead(400).end(JSON.stringify({ error: "Invalid website URL." })); return; }
  if (modes.length > 1 || (modes.length && (modes[0] !== "api" || websites.length))) { response.writeHead(400).end(JSON.stringify({ error: "Invalid integration." })); return; }
  try {
    const result = await referralCodeStatus(ids[0], fetch, chainId);
    if (modes[0] === "api") {
      const enabledChainIds = result.registered
        ? await registryPartnerStatus("global").then(registry => registry.enabledChainIds, () => null) : [];
      response.writeHead(200).end(JSON.stringify({ ...result, enabledChainIds }));
    } else {
      const corsAllowed = result.registered && !!websites[0] && await isCorsOriginAllowed(websites[0]).catch(() => null);
      response.writeHead(200).end(JSON.stringify({ ...result, corsAllowed }));
    }
  }
  catch { response.writeHead(503).end(JSON.stringify({ error: "Affiliate status is temporarily unavailable." })); }
}
