import { verifyMessage as verifyEoaMessage } from "viem";
import type { Config } from "wagmi";
import { verifyMessage } from "wagmi/actions";
import { createLoginMessage } from "./login-message";
import { isCurrentLoginTime } from "./login-time";

export interface LoginSession {
  version: 1;
  address: `0x${string}`;
  origin: string;
  signedAt: string;
  nonce: string;
  signature: `0x${string}`;
}

export const SESSION_KEY = "perpetual-hub-partner-login";

/** Keep the original signed proof in this browser, independently of setup data. */
export function saveLoginSession(session: LoginSession): boolean {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    sessionStorage.removeItem(SESSION_KEY);
    return true;
  } catch {
    return false;
  }
}

/** Whether this browser holds any saved login proof, before the wallet address is known. */
export function hasLoginSession(): boolean {
  try {
    return (localStorage.getItem(SESSION_KEY) ?? sessionStorage.getItem(SESSION_KEY)) !== null;
  } catch {
    return false;
  }
}

export function readLoginSession(
  address: `0x${string}`,
  origin: string,
): LoginSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY) ?? sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const saved: unknown = JSON.parse(raw);
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return null;
    const item = saved as Record<string, unknown>;
    if (
      item.version !== 1 ||
      typeof item.address !== "string" ||
      !/^0x[\da-f]{40}$/i.test(item.address) ||
      item.address.toLowerCase() !== address.toLowerCase() ||
      item.origin !== origin ||
      typeof item.signedAt !== "string" ||
      !Number.isFinite(Date.parse(item.signedAt)) ||
      new Date(item.signedAt).toISOString() !== item.signedAt ||
      !isCurrentLoginTime(item.signedAt) ||
      typeof item.nonce !== "string" ||
      !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(item.nonce) ||
      typeof item.signature !== "string" ||
      !/^0x(?:[\da-f]{2})+$/i.test(item.signature)
    ) return null;
    const session: LoginSession = {
      version: 1,
      address: item.address as `0x${string}`,
      origin,
      signedAt: item.signedAt,
      nonce: item.nonce,
      signature: item.signature as `0x${string}`,
    };
    if (sessionStorage.getItem(SESSION_KEY) !== null) saveLoginSession(session);
    return session;
  } catch {
    return null;
  }
}

/** Restoring access always verifies the exact message that the wallet signed. */
export async function verifyLoginSession(session: LoginSession, config: Config): Promise<boolean> {
  if (!isCurrentLoginTime(session.signedAt)) return false;
  try { if (await verifyEoaMessage({ address: session.address, message: createLoginMessage(session), signature: session.signature })) return true; } catch { /* Try contract wallets. */ }
  return verifyMessage(config, {
    address: session.address,
    message: createLoginMessage(session),
    signature: session.signature,
  });
}

export function clearLoginSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // An unavailable storage API must not prevent clearing in-memory access.
  }
}
