import { createHmac } from "node:crypto";
import { FUNDING_CHAIN_ID, FUNDING_TOKEN_ADDRESS } from "../src/config/funding.js";
import { isSpotFeeQuote } from "../src/features/onboarding/spot/spot-fee-quote.js";
import { feeAmount, feeRecipient } from "./spot-fee-chain.js";
import { PaymentRequired, spotReceiptKey } from "./spot-fee-claim.js";

function authorization(owner: string, recipient: string, amount: string) {
  return createHmac("sha256", spotReceiptKey()).update(JSON.stringify([
    "spot-transfer-target-v1", FUNDING_CHAIN_ID, FUNDING_TOKEN_ADDRESS, owner.toLowerCase(), recipient.toLowerCase(), amount,
  ])).digest("hex");
}

/** The private draft can retain its original collection terms across a configuration change. */
export function quoteSpotFee(owner: string) {
  const recipient = feeRecipient(), amount = String(feeAmount);
  return { recipient, amount, authorization: authorization(owner, recipient, amount) };
}

export function verifySpotFeeQuote(owner: string, value: unknown) {
  if (!isSpotFeeQuote(value) || value.authorization !== authorization(owner, value.recipient, value.amount))
    throw new PaymentRequired("Couldn’t confirm the original payment details. Check your saved fee before paying again.");
  return value;
}
