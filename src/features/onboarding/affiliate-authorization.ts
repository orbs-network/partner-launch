import { sha256, keccak256, stringToHex, type Address, type Hex } from "viem";

const referralTypes = { CreateReferralCode: [
  { name: "user", type: "address" }, { name: "partnerId", type: "string" },
  { name: "code", type: "string" }, { name: "timestamp", type: "uint256" },
] } as const;

export type ReferralAuthorization = { timestamp: number; signature: Hex };
export const REFERRAL_SIGNATURE_WINDOW_MS = 5 * 60_000;

export type SetupConfirmationProof = { kind: "setup"; timestamp: number; signature: Hex };

export interface RegistrationProof {
  sessionPublicKey: Hex;
  sessionExpiresAt: number;
  timestamp: number;
  signature: Hex;
  setupSignature: Hex;
}

export type AffiliateSetupProof = {
  kind: "affiliate-setup";
  registration: RegistrationProof;
  timestamp: number;
  signature: Hex;
};
export type SubmissionProof = SetupConfirmationProof | AffiliateSetupProof;

const loginTypes = { Login: [
  { name: "partnerChainKeyHash", type: "bytes32" }, { name: "user", type: "address" },
  { name: "sessionPublicKey", type: "string" }, { name: "sessionExpiresAt", type: "uint256" }, { name: "timestamp", type: "uint256" },
] } as const;
export function tradingTypedData(chainId: number, rollup: Address, payer: Address, publicKey: string, expiresAt: number, timestamp: number) {
  return { domain: { name: "ProtocolTEE", version: "1", chainId: BigInt(chainId), verifyingContract: rollup }, types: loginTypes, primaryType: "Login", message: { partnerChainKeyHash: sha256(stringToHex(`partner_chain:global:${chainId}`)), user: payer, sessionPublicKey: publicKey, sessionExpiresAt: BigInt(expiresAt), timestamp: BigInt(timestamp) } } as const;
}

export function referralTypedData(chainId: number, rollup: Address, payer: Address, code: string, timestamp: number) {
  return { domain: { name: "ProtocolTEE", version: "1", chainId: BigInt(chainId), verifyingContract: rollup }, types: referralTypes, primaryType: "CreateReferralCode", message: { user: payer, partnerId: "global", code, timestamp: BigInt(timestamp) } } as const;
}

/** Bind a confirmation to this exact request without revealing its access token in the wallet. */
export function setupConfirmationMessage(details: object, requestId: string, accessToken: string, timestamp: number): string {
  const publicDetails = { ...details } as Record<string, unknown>;
  delete publicDetails.contact;
  const digest = keccak256(stringToHex(JSON.stringify({ details: publicDetails, requestId, accessToken, timestamp })));
  return `Confirm your Perps setup\n\nSetup authorization: ${digest}\n\nThis signature does not transfer funds or approve token spending.`;
}
