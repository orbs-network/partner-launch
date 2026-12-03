import type { IncomingMessage } from "node:http";
import { authenticateAnalyticsSession } from "./analytics-session.js";

/** Each protected request carries the wallet's signed, origin-bound login. */
export async function authenticateWallet(request: IncomingMessage, proof: unknown) {
  return (await authenticateAnalyticsSession(proof, request))?.address;
}
