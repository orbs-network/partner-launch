import { isAddress, type Address } from "viem";
import { isRecord } from "../terms-policy.js";

export interface SpotFeeQuote { recipient: Address; amount: string; authorization: string }

export function isSpotFeeQuote(value: unknown): value is SpotFeeQuote {
  return isRecord(value) && typeof value.recipient === "string" && isAddress(value.recipient) &&
    typeof value.amount === "string" && /^\d{1,20}$/.test(value.amount) &&
    typeof value.authorization === "string" && /^[a-f\d]{64}$/.test(value.authorization);
}
