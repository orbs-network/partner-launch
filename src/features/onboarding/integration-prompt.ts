import { API_GUIDE_URL, FRONTEND_REPO_URL, PERPS_API_SKILL_URL } from "../../config/links";
import { generateAccountId } from "./dex-identity";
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
  const fields = [displayName && `DEX name: ${JSON.stringify(displayName)}`, partnerName && `Requested Partner ID: ${JSON.stringify(partnerName)}`, networks.length && `Requested networks: ${JSON.stringify(networks)}`].filter(Boolean).join("\n");
  if (launchPath === "api") return `Integrate dPERPS into my existing DEX or server.

${fields}${fields ? "\n" : ""}Activation status: unknown; verify it independently. Requested values do not establish assignment or activation.

Inspect my project and read the official perps-api-integration SKILL.md and its linked references: ${PERPS_API_SKILL_URL}/SKILL.md
Use the confirmed partner ID and network configuration; never substitute a default lane. Portal setup is not API authentication. API guide: ${API_GUIDE_URL}

${agentGuidance}
${integrationGuidance}`;

  const folderName = generateAccountId(partnerName?.trim() || displayName?.trim() || "my-dperps-app") || "my-dperps-app";
  const folder = `~/Documents/dPERPS/${folderName}`;
  const branding = chooseBranding
    ? "Use available branding or sensible defaults and finalize the design without another approval."
    : "Use available branding; ask about missing preferences together and show the actual preview for my design approval before publication.";
  return `Build and publish my branded dPERPS website.

${fields}${fields ? "\n" : ""}Activation status: unknown; verify it independently.
Permanent project folder: ${JSON.stringify(folder)}
Resolve this folder within ~/Documents/dPERPS and check for symlinks. Preserve existing work; do not overwrite unrelated files.

Read ${safePortalOrigin(portalOrigin)}/launch-bootstrap.html before Git or cloning. Reuse the official checkout or clone ${FRONTEND_REPO_URL} only into an absent or empty folder. Read its AGENTS.md and .agents/skills/partner-launch/SKILL.md and linked references; entry: ${FRONTEND_REPO_URL}/blob/main/.agents/skills/partner-launch/SKILL.md

${branding}
${agentGuidance}
Free hosting only. ${hostingGuidance} Publication does not establish activation. Do not execute real financial transactions during verification. Return link: ${PORTAL}/.`;
}

export const INTEGRATION_PROMPT = createIntegrationPrompt();
