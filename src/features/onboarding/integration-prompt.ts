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
  partnerName?: string;
  networks?: readonly string[];
  launchPath?: "creator" | "api" | null;
  displayName?: string;
  chooseBranding?: boolean;
  portalOrigin?: string;
}

export function createIntegrationPrompt({ partnerName, networks = [], launchPath, displayName, chooseBranding = false, portalOrigin }: IntegrationPromptDetails = {}): string {
  const fields = [displayName && displayName !== partnerName && `DEX name: ${JSON.stringify(displayName)}`, partnerName && `Affiliate ID (referral code): ${JSON.stringify(partnerName)}`, networks.length && `Requested networks: ${JSON.stringify(networks)}`].filter(Boolean).join("\n");
  const safeAffiliate = partnerName && !validateAffiliateId(partnerName) ? partnerName : undefined;
  const affiliateConfig = `Use the global Perps partner lane. Set VITE_PARTNER=global${safeAffiliate ? ` and VITE_AFFILIATE_ID=${safeAffiliate}` : " and set VITE_AFFILIATE_ID after confirming the affiliate ID"} in the DEX project's environment configuration. The affiliate ID is a referral code: check the current frontend implementation and wire this setting into its referral flow. Preserve the wallet owner's consent and existing referral-link signing requirements. The portal requests registration during setup; verify the existing code and reuse it rather than registering a duplicate. If registration is not confirmed, use the supported signed referral-code flow before relying on attribution.`;
  const activationUi = "In the deployed app UI, show a clear, non-blocking status banner while activation is incomplete: ‘Pending team approval’ when the affiliate ID is not registered, or ‘Website approval pending’ when it is registered but the deployed website origin is not allowed. Check the configured affiliate ID and actual browser origin through a trusted status service, refresh the status, and remove the banner when both are confirmed. If status cannot be verified, show ‘Status unavailable’; do not infer a CORS rejection from a generic network error or hardcode a pending status. If no suitable status service is available, report the missing integration rather than inventing one.";
  if (launchPath === "api") return `Integrate dPERPS into my existing DEX or server.

${fields}${fields ? "\n" : ""}Activation is pending team review unless confirmed by Orbs. Requested values do not establish assignment or activation. After integration, report the website origins that need CORS access and contact the Orbs team through the Partner Portal.

The API guide currently describes a partner-controlled account; do not assume a per-user wallet model is supported. Inspect my project and read the official perpetual-hub-api-integration SKILL.md and its linked references: ${PERPS_API_SKILL_URL}/SKILL.md
${affiliateConfig}
${activationUi}
Use the global lane and selected network. Until activation is confirmed, implement against local fixtures. Verify signing, orders and funding with fixtures only, including when following the skill’s acceptance checklist. Portal setup is not API authentication. API guide: ${API_GUIDE_URL}

${agentGuidance}
${integrationGuidance}`;

  const folderName = generateAccountId(partnerName?.trim() || displayName?.trim() || "my-dperps-app") || "my-dperps-app";
  const folder = `~/Documents/dPERPS/${folderName}`;
  const branding = chooseBranding
    ? "Use available branding or sensible defaults and finalize the design without another approval."
    : "Use available branding; ask about missing preferences together and show the actual preview for my design approval before publication.";
  return `Build and publish my branded dPERPS website.

${fields}${fields ? "\n" : ""}Activation is pending team review unless confirmed by Orbs; do not claim it is active based on the preview or publication.
Permanent project folder: ${JSON.stringify(folder)}
Resolve this folder within ~/Documents/dPERPS and check for symlinks. Preserve existing work; do not overwrite unrelated files.

Use the branded local app for review with its development proxy and live market data when available. Pending activation keeps trading read-only; verify deployed-origin REST and WebSocket access separately after publication.

Read ${safePortalOrigin(portalOrigin)}/launch-bootstrap.html before Git or cloning. Reuse the official checkout or clone ${FRONTEND_REPO_URL} only into an absent or empty folder. Read its AGENTS.md and the shared perpetual-hub-dex-launch skill and linked references; entry: ${AGENT_SKILLS_URL}/perpetual-hub-dex-launch/SKILL.md

${affiliateConfig}
${activationUi}

${branding}
${agentGuidance}
Free hosting only. ${hostingGuidance} Publication does not establish activation. Do not execute real financial transactions during verification. Return link: ${PORTAL}/.`;
}

export const INTEGRATION_PROMPT = createIntegrationPrompt();
