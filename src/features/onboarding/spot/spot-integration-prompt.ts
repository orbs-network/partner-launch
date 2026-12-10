import { formatSpotFeePercent } from "./spot-fee";
import { SPOT_APP_REPO_URL, SPOT_DOCS_URL, AGENT_SKILLS_URL } from "@/config/links";
import { generateSpotAppId } from "./app-id";
import { agentGuidance, faviconGuidance, hostingGuidance, integrationGuidance } from "../prompt-guidance";
import type { SpotSetupSnapshot } from "./spot-setup";

export type SpotIntegrationDetails = Pick<SpotSetupSnapshot, "appName" | "feesWallet" | "dexUrl"> &
  Partial<Pick<SpotSetupSnapshot, "tradingFeeTenthsBps" | "integrationMode" | "partnerId">> & {
    provisionalPartnerId?: boolean;
    spotNetworks?: readonly { id: number; name: string }[];
  };

export function spotPromptSummary(setup: SpotIntegrationDetails) {
  return { name: setup.appName, id: setup.partnerId || generateSpotAppId(setup.appName),
    idLabel: setup.provisionalPartnerId || !setup.partnerId ? "Provisional Dex ID" : "Dex ID", networks: setup.spotNetworks };
}

export function createSpotIntegrationPrompt(setup: SpotIntegrationDetails, options: { chooseBranding?: boolean } = {}): string {
  const { id: partnerId, idLabel } = spotPromptSummary(setup);
  const isApp = setup.integrationMode === "ui";
  const safeId = /^[\p{L}\p{M}\p{N}]+$/u.test(partnerId);
  const data = [
    `DEX name: ${JSON.stringify(setup.appName)}`,
    `${idLabel}: ${JSON.stringify(partnerId)}`,
    isApp && safeId && `Suggested deployment APP_ID: ${JSON.stringify(`${partnerId}App`)}`,
    setup.feesWallet && `Requested fees wallet: ${JSON.stringify(setup.feesWallet)}`,
    setup.tradingFeeTenthsBps !== undefined && `Requested trading fee: ${formatSpotFeePercent(setup.tradingFeeTenthsBps)}%`,
    setup.dexUrl && `DEX URL (informational): ${JSON.stringify(setup.dexUrl)}`,
    setup.spotNetworks?.length && `Workspace networks: ${JSON.stringify(setup.spotNetworks.map(({ id, name }) => `${name} (chain ID ${id})`))}`,
  ].filter(Boolean).join("\n");
  if (isApp) return `Build my branded Spot DEX and show me a preview. Ask before publishing.

${data}
${safeId ? `Permanent project folder: ${JSON.stringify(`~/Documents/Spot/${partnerId}`)}\nResolve the folder within ~/Documents/Spot and check for symlinks.` : "Confirm a safe project folder and a separate deployment APP_ID with me before creating the checkout."}

Use ${SPOT_APP_REPO_URL}. Follow its README and the official launch skill, including its theme and hosting references: ${AGENT_SKILLS_URL}/spot-dex-launch/SKILL.md
Reuse any earlier branded checkout and its recorded APP_ID even if the Portal ID changed. Clone only into an absent or empty folder. Set APP_NAME to the DEX name and NEXT_PARTNER to the exact Portal partner ID. Keep a separate, stable APP_ID for the deployment. On updates, reuse its recorded APP_ID. For a new site, if the suggested APP_ID is taken, append the first available numeric suffix starting at 1. Before publishing, compare NEXT_PARTNER with the ID in the submitted setup. An ID shown before payment can change. If the setup is still a draft, finish the local preview and defer publication. Keep fee settings with the Orbs team.

For a new site, if I haven’t supplied a WalletConnect project ID or already chosen, ask once during setup whether I want QR and mobile wallet pairing. Offer to use my existing public project ID, help me create one in Reown, or skip pairing. Continue the launch if I skip or leave this unanswered.
Set NEXT_PUBLIC_DEVELOPER_TOOLS=false locally and in the hosting build. Use the default RPC endpoints unless I request an override. Show the local branded preview, then validate the full app with preview mode off. The published app needs a host that runs Next.js server routes and supports the required shared RPC rate limits.
${options.chooseBranding ? "Use available branding or sensible defaults and finalize the design without another approval." : "Use available branding and ask about missing preferences. Show the actual preview for my design approval."}
${faviconGuidance}
${agentGuidance}
Free hosting only. ${hostingGuidance} Compare the setup network list with the checkout’s SPOT_CHAINS. Report any networks missing from the trade forms and check the intended trading networks with read-only requests. Confirm partner activation for each chain before reporting readiness. Return to the Partner Portal at https://launch.orbs.network/.`;
  return `Integrate Orbs Spot into my existing DEX.

${data}
Use the exact partner ID once Orbs confirms it for the intended chain. While the ID is unconfirmed, use "external" for development and preserve any existing confirmed production configuration. A successful /config response can contain fallback settings. The Orbs team configures the fees wallet and rate.

Inspect my existing router, Liquidity Hub usage, wallet stack and installed SDK versions. If the requested features are unclear, ask whether I need swaps, advanced orders, or both.
For swaps or SDK-based advanced orders, follow the corresponding skill bundled with the installed @orbs-network/spot-ui or @orbs-network/spot-react version. Use spot-swap-integration for swaps, spot-advanced-orders-integration for the core client, and spot-advanced-orders-react-integration for the React provider and hooks. For existing DEX swaps, follow the installed SDK skill’s quote freshness and lower-minimum review rules. The template example uses its own 60-second refresh and signing policy. Use the browser examples in ${SPOT_APP_REPO_URL}/tree/main/examples/spot as references and adapt them to my existing wallet and token registry. For a Liquidity Hub migration, use the bundled liquidity-hub-to-spot-swap-migration skill.
For SDK-free advanced orders, follow ${AGENT_SKILLS_URL}/spot-api-integration/SKILL.md and its linked direct API guide for configuration, signing, submission, history and cancellation. For explicitly SDK-free swaps, confirm a documented swap interface before implementation.
Spot integration guide: ${SPOT_DOCS_URL}

${agentGuidance}
${integrationGuidance}`;
}
