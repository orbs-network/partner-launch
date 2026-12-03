import type { Address, Hex } from "viem";
export const ADMIN_PROOF_TTL_MS = 8 * 60 * 60_000;
export interface AdminProof { address: Address; origin: string; issuedAt: string; nonce: string; signature: Hex }
export function adminSignInMessage(proof: Omit<AdminProof, "signature">): string {
  return ["Orbs Partner Launch — admin sign-in", "", `Wallet: ${proof.address}`, `Website: ${proof.origin}`,
    `Created at: ${proof.issuedAt}`, `Request: ${proof.nonce}`, "", "Authorize reviewing and approving setup requests for 8 hours.",
    "This signature does not transfer funds or approve token spending."].join("\n");
}
