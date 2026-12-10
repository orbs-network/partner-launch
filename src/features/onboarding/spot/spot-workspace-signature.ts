import type { Hash, Hex } from "viem";
import type { SpotSetupSnapshot } from "./spot-setup.js";
import { formatSpotFeePercent } from "./spot-fee.js";
import { TERMS_VERSION } from "../terms-policy.js";

export interface SpotWorkspaceProof {
  issuedAt: string;
  signature: Hex;
}

type SpotWorkspaceDetails = Pick<SpotSetupSnapshot, "appName" | "feesWallet" | "integrationMode" | "tradingFeeTenthsBps" | "dexUrl" | "ownerWallets">;

export type SpotFeeReference = { hash: Hash; manualCreditId?: never } | { manualCreditId: string; hash?: never };

export function spotWorkspaceMessage(setup: SpotWorkspaceDetails, payment: {
  payer: string; partnerId: string; requestId: string; origin: string; issuedAt: string;
} & SpotFeeReference): string {
  return [
    "Create Spot workspace", "",
    payment.hash ? "I authorize this workspace using the deployment fee paid by my wallet."
      : "I authorize this workspace using the deployment fee credit granted to my wallet.",
    `DEX name: ${setup.appName}`, `Dex ID: ${payment.partnerId}`,
    `Integration: ${setup.integrationMode === "ui" ? "Ready-made UI" : "Existing DEX"}`,
    `Platform fee: ${formatSpotFeePercent(setup.tradingFeeTenthsBps)}%`,
    `Revenue wallet: ${setup.feesWallet.toLowerCase()}`,
    ...(setup.dexUrl ? [`DEX URL: ${setup.dexUrl}`] : []),
    ...setup.ownerWallets.map(wallet => `Additional owner: ${wallet.toLowerCase()}`),
    "", `Deposit wallet: ${payment.payer.toLowerCase()}`, payment.hash
      ? `Arbitrum One transaction: ${payment.hash.toLowerCase()}` : `Deployment fee credit: ${payment.manualCreditId}`,
    `Payment reference: ${payment.requestId}`, `Portal: ${payment.origin}`,
    `Terms version: ${TERMS_VERSION}`, `Created at: ${payment.issuedAt}`,
  ].join("\n");
}
