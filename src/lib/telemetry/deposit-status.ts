import { trackEvent } from "./analytics.js";
import type { Product, StoryFields } from "./event-fields.js";

const lastObservation = new Map<string, string>();

// A poll or a restored deposit is an observation, never a new transfer.
export function trackDepositStatus(details: StoryFields & {
  product: Product; walletAddress: string; chainId: number; paymentState: NonNullable<StoryFields["paymentState"]>;
}) {
  if (typeof window === "undefined") return;
  const key = [details.product, details.walletAddress.toLowerCase(), details.chainId, details.partnerId].join("/");
  const observation = [details.paymentState, details.transactionHash].join("/");
  if (lastObservation.get(key) === observation) return;
  lastObservation.set(key, observation);
  trackEvent("deposit-status", "deposit", details, details.paymentState === "invalid" ? "failed" : "info");
}
