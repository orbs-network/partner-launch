import { FUNDING_CHAIN_ID, SPOT_DEPLOYMENT_FEE_AMOUNT } from "../../config/funding.js";
import { PERPS_DEPOSIT_AMOUNT } from "../onboarding/perps-deposit-amount.js";
import type { DepositProduct } from "./admin-deposit.js";

export const CREDIT_SIGNER = "0x50015A452E644F5511fbeeac6B2aD2bf154E40E4";
export const creditSigningWindowMs = 5 * 60_000;
export const creditAmount = (product: DepositProduct) => product === "spot" ? SPOT_DEPLOYMENT_FEE_AMOUNT : PERPS_DEPOSIT_AMOUNT;

export interface CreditGrant {
  product: DepositProduct;
  addresses: string[];
  email: string;
  origin: string;
  nonce: string;
  issuedAt: number;
}

export function creditGrantMessage(grant: CreditGrant) {
  return [
    "Orbs Partner Portal — Grant payment credits",
    "Portal: " + grant.origin,
    "Admin: " + grant.email,
    "Product: " + (grant.product === "spot" ? "Spot deployment fee" : "Perps deposit"),
    "Credit per wallet: " + creditAmount(grant.product) + " USDC",
    "Network: Arbitrum One (" + FUNDING_CHAIN_ID + ")",
    "Wallets (" + grant.addresses.length + "):",
    ...grant.addresses.map(address => address.trim().toLowerCase()),
    "Expires: " + new Date(grant.issuedAt + creditSigningWindowMs).toISOString(),
    "Grant ID: " + grant.nonce,
  ].join("\n");
}
