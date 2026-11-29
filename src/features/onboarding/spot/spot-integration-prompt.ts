import { formatSpotFeePercent } from "./spot-fee";
import { SPOT_APP_REPO_URL, SPOT_DOCS_URL, SPOT_SKILLS_URL } from "@/config/links";
import { generateSpotAppId } from "./app-id";
import { agentGuidance, hostingGuidance, integrationGuidance } from "../prompt-guidance";
import type { SpotSetupSnapshot } from "./spot-setup";

export type SpotIntegrationDetails = Pick<SpotSetupSnapshot, "appName" | "feesWallet" | "dexUrl"> & Partial<Pick<SpotSetupSnapshot, "tradingFeeTenthsBps" | "integrationMode">> & { partnerId?: string };

export function createSpotIntegrationPrompt(setup: SpotIntegrationDetails, options: { chooseBranding?: boolean } = {}): string {
  const partnerId = setup.partnerId || generateSpotAppId(setup.appName);
  const safeId = /^[\p{L}\p{M}\p{N}]+$/u.test(partnerId);
  const data = [
    `DEX name: ${JSON.stringify(setup.appName)}`,
    `Suggested Partner ID (not assigned): ${JSON.stringify(partnerId)}`,
    `Requested fees wallet: ${JSON.stringify(setup.feesWallet)}`,
    setup.tradingFeeTenthsBps === undefined ? "" : `Requested trading fee: ${formatSpotFeePercent(setup.tradingFeeTenthsBps)}%`,
    setup.dexUrl ? `DEX URL (informational): ${JSON.stringify(setup.dexUrl)}` : "",
  ].filter(Boolean).join("\n");
  if (setup.integrationMode === "ui") return `Build my branded Spot DEX and show me a preview. Ask before publishing.

${data}
Activation status: unknown; verify it independently.
${safeId ? `App ID: ${JSON.stringify(`${partnerId}App`)}\nPermanent project folder: ${JSON.stringify(`~/Documents/Spot/${partnerId}`)}\nResolve the folder within ~/Documents/Spot and check for symlinks.` : "The Partner ID is unsafe for a project folder or App ID; resolve it with me before deriving either."}

Use ${SPOT_APP_REPO_URL} and read .agents/skills/spot-partner-setup/SKILL.md and its references: ${SPOT_APP_REPO_URL}/blob/main/.agents/skills/spot-partner-setup/SKILL.md
Reuse the existing checkout or clone only into an absent or empty folder. Use the supplied Partner ID as NEXT_PARTNER and the separate App ID as APP_ID; neither proves activation. The fees wallet and trading fee are team-side configuration, not application environment settings.

${options.chooseBranding ? "Use available branding or sensible defaults and finalize the design without another approval." : "Use available branding; ask about missing preferences together and show the actual preview for my design approval."}
${agentGuidance}
Free hosting only. ${hostingGuidance} Preserve RPC security and report unavailable functionality; a website does not establish activation. Do not execute real financial transactions during verification. Return link: https://launch.orbs.network/.`;
  return `Integrate Orbs Spot into my existing DEX.

${data}
Activation status: unknown; verify it independently. The suggested ID and fees wallet do not establish assignment, activation or ownership.

Inspect the project and requested features. Follow the matching version-bundled SKILL.md and references, or the matching release's official skill if absent. Select compatible SDKs without unnecessary upgrades:
- Swaps: ${SPOT_SKILLS_URL}/spot-swap-integration/SKILL.md
- React advanced orders: ${SPOT_SKILLS_URL}/spot-advanced-orders-react-integration/SKILL.md
- TypeScript advanced orders: ${SPOT_SKILLS_URL}/spot-advanced-orders-integration/SKILL.md
- Liquidity Hub migration: ${SPOT_SKILLS_URL}/liquidity-hub-to-spot-swap-migration/SKILL.md
Guide: ${SPOT_DOCS_URL}

${agentGuidance}
${integrationGuidance}`;
}
