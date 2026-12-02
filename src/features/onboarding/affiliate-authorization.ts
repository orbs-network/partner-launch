import { keccak256, stringToHex, type Address, type Hex } from "viem";

const referralTypes = { CreateReferralCode: [
  { name: "user", type: "address" }, { name: "partnerId", type: "string" },
  { name: "code", type: "string" }, { name: "timestamp", type: "uint256" },
] } as const;

export type AffiliateCreationProof = { kind: "affiliate"; timestamp: number; signature: Hex };
export type SetupConfirmationProof = { kind: "setup"; timestamp: number; signature: Hex };
export type PerpsSubmissionProof = AffiliateCreationProof | SetupConfirmationProof;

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
