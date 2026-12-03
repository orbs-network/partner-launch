import { AGENT_SKILLS_URL, API_GUIDE_URL, FRONTEND_REPO_URL, PERPS_API_SKILL_URL } from "../../config/links";
import { generateAccountId } from "./dex-identity";
import { validateAffiliateId } from "./affiliate-id";
import { agentGuidance, hostingGuidance, integrationGuidance } from "./prompt-guidance";

const PORTAL = "https://launch.orbs.network";

function safePortalOrigin(value?: string): string {
  try {
    const url = new URL(value ?? PORTAL);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (!url.username && !url.password && (url.protocol === "https:" || (url.protocol === "http:" && local))) return url.origin;
  } catch { /* Fall back to the canonical portal. */ }
  return PORTAL;
}

export interface IntegrationPromptDetails {
  /** Older prompt callers supplied the affiliate code under this name. */
  partnerName?: string;
  affiliateId?: string;
  legacyPartnerId?: string;
  networks?: readonly string[];
  launchPath?: "creator" | "api" | null;
  displayName?: string;
  chooseBranding?: boolean;
  portalOrigin?: string;
}

export function createIntegrationPrompt({ partnerName, legacyPartnerId, affiliateId = legacyPartnerId ? undefined : partnerName, networks = [], launchPath, displayName, chooseBranding = false, portalOrigin }: IntegrationPromptDetails = {}): string {
  const code = affiliateId && !validateAffiliateId(affiliateId) ? affiliateId.toUpperCase() : undefined;
  const legacy = !code && !!legacyPartnerId;
  const fields = [
    displayName && `DEX name: ${JSON.stringify(displayName)}`,
    code && `Affiliate ID: ${JSON.stringify(code)}`,
    legacy && `Saved Partner ID: ${JSON.stringify(legacyPartnerId)}`,
    networks.length && `Requested networks: ${JSON.stringify(networks)}`,
  ].filter(Boolean).join("\n");
  const routing = legacy
    ? "This older setup records a Partner ID. Confirm its assigned lane and preserve that routing for REST, WebSocket subscriptions and signing."
    : "Use global as the backend Partner ID for REST requests, WebSocket subscriptions and signing on the selected network. Set X-Partner-ID to global, X-Chain-ID to the numeric chain ID and X-Partner-Chain-Key to global:<chainId>.";
  const referral = code
    ? `Use the exact referral code ${JSON.stringify(code)} from the portal. Verify its registration and preserve existing referral links. Linking a trader requires the trader’s explicit consent and wallet signature.`
    : "Request the registered Affiliate ID from the workspace before configuring referrals. Keep it separate from the DEX name and the routing Partner ID.";
  const frontendConfiguration = legacy ? "" : `Check that the frontend revision reads VITE_AFFILIATE_ID and uses the fixed global lane. ${code ? `Set VITE_AFFILIATE_ID=${code} in the DEX project's local and hosting build environments.` : "Obtain the registered code before configuring VITE_AFFILIATE_ID."} If the checkout only supports VITE_PARTNER, report the compatibility issue and obtain an affiliate-aware revision before publishing.`;
  const activationUi = "In the deployed app UI, show a clear, non-blocking status banner while activation is incomplete: ‘Affiliate ID registration pending’ when the Affiliate ID is not registered, or ‘Website access pending’ when it is registered but the deployed website origin is not allowed. Check the configured Affiliate ID and actual browser origin through a trusted status service, refresh the status, and remove the banner when both are confirmed. If status cannot be verified, show ‘Status unavailable’; do not infer a CORS rejection from a generic network error or hardcode a pending status. If no suitable status service is available, report the missing integration rather than inventing one.";
  if (launchPath === "api") return `Integrate dPERPS into my existing DEX or server.

${fields}${fields ? "\n" : ""}Verify the selected trading lane before reporting readiness.

The API guide currently describes a partner-controlled account; do not assume a per-user wallet model is supported. Inspect my project and read the official perpetual-hub-api-integration SKILL.md and its linked references: ${PERPS_API_SKILL_URL}/SKILL.md
${routing}
${code ? `Use ${JSON.stringify(code)} as the referral code.` : "Obtain the registered Affiliate ID from the workspace before implementing attribution."}

On the selected lane, call GET /api/v1/referrals/check/<code>?partnerId=<partnerId> and require valid=true. Read GET /api/v1/referrals/user/<user>?partnerId=<partnerId> for the trading account wallet. Preserve any existing linkedCode and skip self-referrals when creatorAddress matches the wallet.
For an unlinked account that opts in, have the account wallet sign the lane’s EIP-712 LinkReferralCode message with partnerChainKeyHash, user, partnerId, code and a fresh Unix timestamp in milliseconds. POST /api/v1/referrals/link with JSON { partnerId, user, code, timestamp, signature }, using the exact signed values. Attribution is a one-time link for that account in the lane. Keep order payloads unchanged. If delivery is uncertain, read the wallet’s linkedCode before retrying.

For a browser integration, verify access from its deployed origin. Until activation is confirmed, implement against local fixtures. Verify signing, orders and funding with fixtures only, including when following the skill’s acceptance checklist. Portal setup is not API authentication. API guide: ${API_GUIDE_URL}

${agentGuidance}
${integrationGuidance}`;

  const folderName = generateAccountId(code || legacyPartnerId?.trim() || displayName?.trim() || "my-dperps-app") || "my-dperps-app";
  const folder = `~/Documents/dPERPS/${folderName}`;
  const branding = chooseBranding
    ? "Use available branding or sensible defaults and finalize the design without another approval."
    : "Use available branding; ask about missing preferences together and show the actual preview for my design approval before publication.";
  return `Build and publish my branded dPERPS website.

${fields}${fields ? "\n" : ""}Verify the selected trading lane and deployed website access before reporting that trading is live.
Permanent project folder: ${JSON.stringify(folder)}
Resolve this folder within ~/Documents/dPERPS and check for symlinks. Preserve existing work; do not overwrite unrelated files.

Use the branded local app for review with its development proxy and live market data when available. Pending activation keeps trading read-only; verify deployed-origin REST and WebSocket access separately after publication.

Read ${safePortalOrigin(portalOrigin)}/launch-bootstrap.html before Git or cloning. Reuse the official checkout or clone ${FRONTEND_REPO_URL} only into an absent or empty folder. Read its AGENTS.md and the shared perpetual-hub-dex-launch skill and linked references; entry: ${AGENT_SKILLS_URL}/perpetual-hub-dex-launch/SKILL.md

${routing}
${referral}
${frontendConfiguration}
${legacy ? "Check the assigned lane’s activation status before enabling trading." : activationUi}

${branding}
${agentGuidance}
Free hosting only. ${hostingGuidance} Publication does not establish activation. Do not execute real financial transactions during verification. Return link: ${PORTAL}/.`;
}

export const INTEGRATION_PROMPT = createIntegrationPrompt();
