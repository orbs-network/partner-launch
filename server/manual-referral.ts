import { verifyTypedData, type Address, type Hex } from "viem";
import { REFERRAL_SIGNATURE_WINDOW_MS, referralTypedData } from "../src/features/onboarding/affiliate-authorization.js";
import { validateAffiliateId } from "../src/features/onboarding/affiliate-id.js";
import { isRecord } from "../src/features/onboarding/terms-policy.js";
import { resolvePerpsDepositTarget } from "./perps-deposit-target.js";
import { NotificationRequestError } from "./setup-notification.js";

export async function manualReferralDetails(chainId: number, owner: Address, affiliateId: string, proof: unknown) {
  const invalid = validateAffiliateId(affiliateId);
  if (invalid) throw new NotificationRequestError(400, invalid);
  if (!isRecord(proof) || typeof proof.timestamp !== "number" || !Number.isSafeInteger(proof.timestamp) ||
      typeof proof.signature !== "string" || !/^0x[0-9a-f]{130}$/i.test(proof.signature))
    throw new NotificationRequestError(400, "Sign the Dex ID request with your owner wallet.");
  const { timestamp } = proof;
  const signature = proof.signature as Hex;
  const code = affiliateId.toUpperCase();
  if (Math.abs(Date.now() - timestamp) > REFERRAL_SIGNATURE_WINDOW_MS)
    throw new NotificationRequestError(409, "Your Dex ID signature expired. Submit again to sign a fresh request.");
  const { rollup } = await resolvePerpsDepositTarget(chainId);
  const valid = await verifyTypedData({ address: owner, ...referralTypedData(chainId, rollup, owner, code, timestamp), signature }).catch(() => false);
  if (!valid) throw new NotificationRequestError(403, "The Dex ID signature does not match this wallet, code and network.");
  const expires = new Date(timestamp + REFERRAL_SIGNATURE_WINDOW_MS).toISOString();
  return [
    "Manual DEX ID registration pending",
    "POST /api/v1/referrals/code",
    `X-Partner-Chain-Key: global:${chainId} · X-Partner-ID: global · X-Chain-ID: ${chainId}`,
    `Submit by ${expires}`,
    JSON.stringify({ user: owner, partnerId: "global", code, timestamp, signature }),
  ].join("\n");
}
