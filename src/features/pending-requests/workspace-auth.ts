import { withTimeout } from "../../lib/abort-signal.js";
import { fetchRead } from "../../lib/fetch-read.js";
import type { Address, Hex } from "viem";
import { createLoginMessage } from "../login/login-message";
import { readLoginSession, saveLoginSession, type LoginSession } from "../login/login-session";

type SignMessage = (args: { account: Address; message: string }) => Promise<Hex>;

/** Reuse the current wallet's signed login after the server has accepted it. */
export async function postAsWallet(url: string, body: Record<string, unknown>, address: Address, signMessage: SignMessage,
  assertCurrent: () => void, readOnly = false): Promise<Response> {
  const send = (proof: LoginSession | null) => {
    const init = {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, address, ...(proof ? { proof } : {}) }),
    };
    return readOnly ? fetchRead(url, init, fetch, true) : fetch(url, { ...init, signal: withTimeout() });
  };
  assertCurrent();
  const first = await send(readLoginSession(address, window.location.origin));
  if (first.status !== 401) return first;
  assertCurrent();
  const details = { address, origin: window.location.origin, signedAt: new Date().toISOString(), nonce: crypto.randomUUID() };
  const signature = await signMessage({ account: address, message: createLoginMessage(details) });
  assertCurrent();
  const proof = { ...details, version: 1, signature } as const;
  const response = await send(proof);
  assertCurrent();
  if (response.ok) saveLoginSession(proof);
  return response;
}
