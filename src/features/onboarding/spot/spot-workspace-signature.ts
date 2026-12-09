import type { Hash, Hex } from "viem";
import type { SpotSetupSnapshot } from "./spot-setup.js";
import { formatSpotFeePercent } from "./spot-fee.js";
import { TERMS_VERSION } from "../terms-policy.js";

export interface SpotWorkspaceProof {
  issuedAt: string;
  signature: Hex;
}

type SpotWorkspaceDetails = Pick<SpotSetupSnapshot, "appName" | "feesWallet" | "integrationMode" | "tradingFeeTenthsBps" | "dexUrl" | "ownerWallets">;

export function spotWorkspaceMessage(setup: SpotWorkspaceDetails, payment: {
  payer: string; partnerId: string; requestId: string; hash: Hash; origin: string; issuedAt: string;
}): string {
  return [
    "Create Spot workspace", "",
    "I authorize this workspace using the deployment fee paid by my wallet.",
    `DEX name: ${setup.appName}`, `Dex ID: ${payment.partnerId}`,
    `Integration: ${setup.integrationMode === "ui" ? "Ready-made UI" : "Existing DEX"}`,
    `Platform fee: ${formatSpotFeePercent(setup.tradingFeeTenthsBps)}%`,
    `Revenue wallet: ${setup.feesWallet.toLowerCase()}`,
    ...(setup.dexUrl ? [`DEX URL: ${setup.dexUrl}`] : []),
    ...setup.ownerWallets.map(wallet => `Additional owner: ${wallet.toLowerCase()}`),
    "", `Deposit wallet: ${payment.payer.toLowerCase()}`, `Arbitrum One transaction: ${payment.hash.toLowerCase()}`,
    `Payment reference: ${payment.requestId}`, `Portal: ${payment.origin}`,
    `Terms version: ${TERMS_VERSION}`, `Created at: ${payment.issuedAt}`,
  ].join("\n");
}
