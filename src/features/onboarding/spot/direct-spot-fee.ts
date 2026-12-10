import { sha256, stringToHex } from "viem";

/** The owner can recover this transfer by hash even if the private local draft was lost. */
export function directSpotFeeTag(owner: string, baseId: string) {
  return sha256(stringToHex(JSON.stringify(["spot-workspace-fee-v2", owner.toLowerCase(), baseId.toLowerCase()])));
}

/** Older signed attempts used the private draft nonce in their transfer commitment. */
export function legacySpotFeeTag(owner: string, partnerId: string, paymentId: string) {
  return sha256(stringToHex(JSON.stringify(["spot-fee-v1", owner, partnerId.toLowerCase(), paymentId])));
}
