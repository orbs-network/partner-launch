import { keccak256, stringToHex } from "viem";
import { createRequestAttempt } from "./request-attempt";

const key = "partner-portal-perps-submission-v1";

/** Keep the same credentials across reloads without saving contact or setup details. */
export function perpsRequestAttempt(scope: string) {
  const fingerprint = keccak256(stringToHex(scope));
  try {
    const previous = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (previous?.fingerprint === fingerprint &&
        typeof previous.requestId === "string" && /^[\da-f-]{36}$/i.test(previous.requestId) &&
        typeof previous.accessToken === "string" && /^[\da-f]{64}$/i.test(previous.accessToken)) {
      return { requestId: previous.requestId as string, accessToken: previous.accessToken as string };
    }
    const attempt = createRequestAttempt()(scope);
    sessionStorage.setItem(key, JSON.stringify({ fingerprint, ...attempt }));
    return attempt;
  } catch {
    throw new Error("Enable browser storage before submitting so you can safely retry.");
  }
}

export function clearPerpsRequestAttempt() {
  try { sessionStorage.removeItem(key); } catch { /* Workspace creation already committed. */ }
}
