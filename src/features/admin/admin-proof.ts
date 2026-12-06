import type { Address, Hex } from "viem";
export const ADMIN_PROOF_TTL_MS = 8 * 60 * 60_000;
export interface AdminProof { address: Address; origin: string; issuedAt: string; nonce: string; signature: Hex }
function signInMessage(proof: Omit<AdminProof, "signature">, purpose: string): string {
  return ["Orbs Partner Launch — admin sign-in", "", `Wallet: ${proof.address}`, `Website: ${proof.origin}`,
    `Created at: ${proof.issuedAt}`, `Request: ${proof.nonce}`, "", purpose,
    "This signature does not transfer funds or approve token spending."].join("\n");
}
export function adminSignInMessage(proof: Omit<AdminProof, "signature">): string {
  return signInMessage(proof, "Authorize managing DEX changes for 8 hours.");
}
export function legacyAdminSignInMessage(proof: Omit<AdminProof, "signature">): string {
  return signInMessage(proof, "Authorize reviewing and approving setup requests for 8 hours.");
}
