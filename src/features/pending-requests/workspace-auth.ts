import { portalFetch } from "../../lib/telemetry/portal-fetch.js";
import { withTimeout } from "../../lib/abort-signal.js";
import { fetchRead } from "../../lib/fetch-read.js";
import type { Address, Hex } from "viem";
import { createLoginMessage } from "../login/login-message";
import { readLoginSession, saveLoginSession, type LoginSession } from "../login/login-session";

type SignMessage = (args: { account: Address; message: string }) => Promise<Hex>;

/** Reuse the current wallet's signed login after the server has accepted it. */
export async function postAsWallet(url: string, body: Record<string, unknown>, address: Address, signMessage: SignMessage,
  assertCurrent: () => void, { readOnly = false, requiresProof = false }: { readOnly?: boolean; requiresProof?: boolean } = {}): Promise<Response> {
  const send = async (proof: LoginSession | null) => {
    const init = {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, address, ...(proof ? { proof } : {}) }),
    };
    if (readOnly) return fetchRead(url, init, portalFetch, true);
    const signal = withTimeout(undefined, 30_000);
    try {
      return await portalFetch(url, { ...init, signal });
    } catch (error) {
      if (signal.aborted) throw new Error("Couldn’t confirm the update. Refresh your workspace before retrying.");
      throw error;
    }
  };
  assertCurrent();
  const saved = readLoginSession(address, window.location.origin);
  if (saved || !requiresProof) {
    const first = await send(saved);
    if (first.status !== 401) return first;
    assertCurrent();
  }
  const details = { address, origin: window.location.origin, signedAt: new Date().toISOString(), nonce: crypto.randomUUID() };
  const signature = await signMessage({ account: address, message: createLoginMessage(details) });
  assertCurrent();
  const proof = { ...details, version: 1, signature } as const;
  const response = await send(proof);
  assertCurrent();
  if (response.ok) saveLoginSession(proof);
  return response;
}
