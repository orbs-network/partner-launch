import { AGENT_SKILLS_URL, API_GUIDE_URL, FRONTEND_REPO_URL, PERPS_API_SKILL_URL } from "../../config/links";
import { generateAccountId } from "./dex-identity";
import { validateAffiliateId } from "./affiliate-id";
import { agentGuidance, faviconGuidance, hostingGuidance, integrationGuidance } from "./prompt-guidance";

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
  provisional?: boolean;
  legacyPartnerId?: string;
  requestedPartnerId?: string;
  networks?: readonly string[];
  launchPath?: "creator" | "api" | null;
  displayName?: string;
  chooseBranding?: boolean;
  portalOrigin?: string;
}

export function createIntegrationPrompt({ partnerName, legacyPartnerId, requestedPartnerId, provisional, affiliateId = legacyPartnerId ? undefined : partnerName, networks = [], launchPath, displayName, chooseBranding = false, portalOrigin }: IntegrationPromptDetails = {}): string {
  const code = affiliateId && !validateAffiliateId(affiliateId) ? affiliateId.toUpperCase() : undefined;
  const legacy = !code && !!legacyPartnerId;
  const fields = [
    displayName && `DEX name: ${JSON.stringify(displayName)}`,
    requestedPartnerId && `Requested Partner ID (awaiting review): ${JSON.stringify(requestedPartnerId)}`,
    code && `${provisional ? "Provisional Dex ID" : "DEX ID"}: ${JSON.stringify(code)}`,
    provisional && code && "Use this Dex ID for the preview. Confirm the ID in the submitted setup before enabling production attribution.",
    legacy && `Saved Partner ID: ${JSON.stringify(legacyPartnerId)}`,
    networks.length && `Requested networks: ${JSON.stringify(networks)}`,
  ].filter(Boolean).join("\n");
  const portal = safePortalOrigin(portalOrigin);
  const routing = legacy
    ? "This older setup records a Partner ID. Confirm its assigned lane and preserve that routing for REST, WebSocket subscriptions and signing."
    : "Use global as the backend Partner ID for REST requests, WebSocket subscriptions and signing on the selected network. Set X-Partner-ID to global, X-Chain-ID to the numeric chain ID and X-Partner-Chain-Key to global:<chainId>.";
  const referral = code
    ? "Use the supplied DEX ID as the referral code. Verify its registration on the selected lane."
    : legacy
      ? "Preserve this setup’s referral configuration. Only configure attribution if it has a separately confirmed referral code."
      : affiliateId
        ? "The saved referral code is incompatible with the current client. Confirm a supported DEX ID with the team before configuring attribution."
        : "Start with local development. After submitting your setup, copy the assigned DEX ID from My setups before configuring attribution.";
  if (launchPath === "api") {
    const linkInstructions = legacy ? "" : `

For attribution, check GET /api/v1/referrals/check/<code>?partnerId=<partnerId> for valid=true. Read GET /api/v1/referrals/user/<user>?partnerId=<partnerId> for the account wallet. Preserve existing links, report a different linkedCode.code and skip self-referrals. For an unlinked wallet whose owner consents, implement the account-wallet EIP-712 LinkReferralCode signature and POST /api/v1/referrals/link with the exact signed values from the reference. After an uncertain response, reread linkedCode.code before retrying. Keep the referral code out of lane headers and order payloads.`;
    return `Integrate dPERPS into my existing DEX or server.

${fields}

Read the official API guide (${API_GUIDE_URL}), the integration skill and its linked API reference (${PERPS_API_SKILL_URL}/SKILL.md). The guide covers one partner-controlled trading account. Inspect my existing wallet and signing architecture before implementing the requested features.

${routing}
${referral}${linkInstructions}

Use the account wallet for login and withdrawals, and the registered session key for orders and private streams. Portal proofs authorize no trading actions. Verify signing, exact numeric scales and uncertain order outcomes with offline fixtures. Use read-only config and market requests on the selected lane. For browser clients, check REST and WebSocket access from the deployed origin.

${agentGuidance}
${integrationGuidance}`;
  }

  const frontendConfiguration = code
    ? `Set VITE_DEX_ID=${code} for local, preview and production builds. Verify the checkout reads VITE_DEX_ID and rebuild after changes.`
    : legacy ? referral : `${referral} Set VITE_DEX_ID to the assigned code before publishing the attributed site.`;
  const folderName = generateAccountId(code || legacyPartnerId?.trim() || displayName?.trim() || "my-dperps-app") || "my-dperps-app";
  const folder = `~/Documents/dPERPS/${folderName}`;
  const branding = chooseBranding
    ? "Use available branding or sensible defaults and finalize the design without another approval."
    : "Use available branding. Ask about missing preferences and wait for my approval of the branded preview before publication.";
  return `Build and publish my branded dPERPS website.

${fields}${fields ? "\n" : ""}Permanent project folder for a new checkout: ${JSON.stringify(folder)}
If I already have a branded preview or deployment for this DEX, reuse its verified checkout and DEPLOYMENT.md. Otherwise resolve the folder within ~/Documents/dPERPS and check for symlinks.

Before using Git, read ${portal}/launch-bootstrap.html and ${AGENT_SKILLS_URL}/perpetual-hub-dex-launch/SKILL.md.
Use ${FRONTEND_REPO_URL}. Clone only into an absent or empty folder. Read the checkout’s AGENTS.md and follow the skill’s branding, preview and hosting references.

${routing}
${frontendConfiguration}
${legacy ? "Verify the assigned lane against the deployed client before reporting trading readiness." : "Preserve the template’s referral checks. An unregistered DEX ID disables Enable Trading and a failed check offers retry. Opening orders require a fresh matching wallet link. Existing authenticated sessions retain cancellation and reduce-only exits."}
Show the branded app running locally. Use the development proxy for read-only market data and treat the bundled chain registry as preview configuration. The stock registry contains only Arbitrum One. Report any requested network missing from the checkout and verify deployed-origin REST and WebSocket access before reporting trading readiness.

${branding}
${faviconGuidance}
${agentGuidance}
Free hosting only. ${hostingGuidance} Use read-only checks without wallet signatures or transactions. If my Perps setup has no website URL after publication, direct me to add the verified HTTPS address in My setups. Return me to the original Partner Portal tab (${portal}/).`;
}

export const INTEGRATION_PROMPT = createIntegrationPrompt();
