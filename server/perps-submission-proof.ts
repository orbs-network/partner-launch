import { verifyMessage, verifyTypedData, type Address, type Hex } from "viem";
import { publicKeyToAddress } from "viem/accounts";
import { verifyWalletMessage } from "./verify-wallet-signature.js";
import { resolvePerpsDepositTarget } from "./perps-deposit-target.js";
import { referralTypedData, setupConfirmationMessage, tradingTypedData } from "../src/features/onboarding/affiliate-authorization.js";
import type { preparePerpsRequest } from "../src/features/onboarding/perps-request.js";
import { isRecord } from "../src/features/onboarding/terms-policy.js";

type Setup = ReturnType<typeof preparePerpsRequest>;
const WINDOW_MS = 5 * 60_000;
const SESSION_MS = 24 * 60 * 60_000;
const signature65 = (value: unknown): value is Hex => typeof value === "string" && /^0x[\da-f]{130}$/i.test(value);

/** Setup proofs authorize one exact submission. Workspace edits use a separate wallet session. */
export async function verifyPerpsSubmissionProof(proof: unknown, setup: Setup, attempt: { requestId: string; accessToken: string }, resolveTarget = resolvePerpsDepositTarget): Promise<boolean> {
  if (!isRecord(proof) || !Number.isSafeInteger(proof.timestamp) ||
    !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(attempt.requestId) || !/^[\da-f]{64}$/i.test(attempt.accessToken)) return false;
  const timestamp = Number(proof.timestamp), address = setup.ownerWallet as Address, chainId = setup.chainIds[0];
  const message = (signedAt: number) => setupConfirmationMessage(setup, attempt.requestId, attempt.accessToken, signedAt);
  if (proof.kind === "setup") {
    if (Math.abs(Date.now() - timestamp) > WINDOW_MS || typeof proof.signature !== "string" || !/^0x(?:[\da-f]{2}){1,8192}$/i.test(proof.signature)) return false;
    return verifyWalletMessage(address, message(timestamp), proof.signature as Hex, chainId);
  }
  const registration = proof.registration;
  if (proof.kind !== "affiliate-setup" || !isRecord(registration) || !signature65(proof.signature) ||
    !signature65(registration.signature) || !signature65(registration.setupSignature) ||
    typeof registration.sessionPublicKey !== "string" || !/^0x04[\da-f]{128}$/i.test(registration.sessionPublicKey) ||
    !Number.isSafeInteger(registration.timestamp) || !Number.isSafeInteger(registration.sessionExpiresAt)) return false;
  const registeredAt = Number(registration.timestamp), expiresAt = Number(registration.sessionExpiresAt);
  if (expiresAt !== registeredAt + SESSION_MS || Date.now() >= expiresAt || timestamp < registeredAt || timestamp >= expiresAt || timestamp > Date.now() + WINDOW_MS) return false;
  const sessionKey = registration.sessionPublicKey as Hex;
  if (!await verifyMessage({ address: publicKeyToAddress(sessionKey), message: message(registeredAt), signature: registration.setupSignature })) return false;
  const { rollup } = await resolveTarget(chainId);
  const [registered, created] = await Promise.all([
    verifyTypedData({ address, ...tradingTypedData(chainId, rollup, address, sessionKey, expiresAt, registeredAt), signature: registration.signature }),
    verifyTypedData({ address, ...referralTypedData(chainId, rollup, address, setup.affiliateId.toUpperCase(), timestamp), signature: proof.signature }),
  ]);
  return registered && created;
}
