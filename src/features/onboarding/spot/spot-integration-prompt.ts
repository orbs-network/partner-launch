import { formatSpotFeePercent } from "./spot-fee";
import { SPOT_APP_REPO_URL, SPOT_DOCS_URL, AGENT_SKILLS_URL } from "@/config/links";
import { generateSpotAppId } from "./app-id";
import { agentGuidance, hostingGuidance, integrationGuidance } from "../prompt-guidance";
import type { SpotSetupSnapshot } from "./spot-setup";

export type SpotIntegrationDetails = Pick<SpotSetupSnapshot, "appName" | "feesWallet" | "dexUrl"> & Partial<Pick<SpotSetupSnapshot, "tradingFeeTenthsBps" | "integrationMode">> & { partnerId?: string };

export function createSpotIntegrationPrompt(setup: SpotIntegrationDetails, options: { chooseBranding?: boolean } = {}): string {
  const partnerId = setup.partnerId || generateSpotAppId(setup.appName);
  const safeId = /^[\p{L}\p{M}\p{N}]+$/u.test(partnerId);
  const data = [
    `DEX name: ${JSON.stringify(setup.appName)}`,
    `Spot partner ID (requested, not yet assigned): ${JSON.stringify(partnerId)}`,
    safeId ? `Deployment ID (APP_ID, distinct from partner ID): ${JSON.stringify(`${partnerId}App`)}` : "",
    `Requested fees wallet: ${JSON.stringify(setup.feesWallet)}`,
    setup.tradingFeeTenthsBps === undefined ? "" : `Requested trading fee: ${formatSpotFeePercent(setup.tradingFeeTenthsBps)}%`,
    setup.dexUrl ? `DEX URL (informational): ${JSON.stringify(setup.dexUrl)}` : "",
  ].filter(Boolean).join("\n");
  if (setup.integrationMode === "ui") return `Build my branded Spot DEX and show me a preview. Ask before publishing.

${data}
Activation is pending team review unless confirmed by Orbs.
${safeId ? `Permanent project folder: ${JSON.stringify(`~/Documents/Spot/${partnerId}`)}\nResolve the folder within ~/Documents/Spot and check for symlinks.` : "The Partner ID is unsafe for a project folder or App ID; resolve it with me before deriving either."}

Use ${SPOT_APP_REPO_URL} and read the shared spot-dex-launch skill and its references: ${AGENT_SKILLS_URL}/spot-dex-launch/SKILL.md
Reuse the existing checkout or clone only into an absent or empty folder. Use the supplied Partner ID as NEXT_PARTNER and the separate App ID as APP_ID; neither proves activation. The fees wallet and trading fee are team-side configuration, not application environment settings.

${options.chooseBranding ? "Use available branding or sensible defaults and finalize the design without another approval." : "Use available branding; ask about missing preferences together and show the actual preview for my design approval."}
${agentGuidance}
Free hosting only. ${hostingGuidance} Use the app’s default RPC endpoints unless I request a custom provider. Verify available networks and report unavailable functionality; a website does not establish activation. Do not execute real financial transactions during verification. Return link: https://launch.orbs.network/.`;
  return `Integrate Orbs Spot into my existing DEX.

${data}
Activation is pending team review unless confirmed by Orbs. The requested ID and fees wallet do not establish assignment, activation or ownership. Use "external" until Orbs confirms the requested partner ID, then update the integration. The fee wallet and rate are team-side configuration, not API fields. Spot review can take up to 48 hours; check My workspaces in the Partner Portal or contact https://t.me/dTWAPSupportGroup.

Read the official Spot API integration skill and follow its linked references: ${AGENT_SKILLS_URL}/spot-api-integration/SKILL.md
Inspect my existing router, Liquidity Hub usage, installed SDKs and requested features. If the scope is unclear, ask “Do you want swaps, advanced orders, or both?” Follow the direct API instructions for SDK-free advanced orders. For swaps, SDK-based advanced orders or a Liquidity Hub migration, use the relevant instructions for the installed SDK version as directed by the shared skill.
Guide: ${SPOT_DOCS_URL}

${agentGuidance}
${integrationGuidance}`;
}
