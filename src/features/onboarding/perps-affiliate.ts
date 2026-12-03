import { withTimeout } from "../../lib/abort-signal.js";
import type { Config } from "wagmi";
import { getAccount, signTypedData, switchChain } from "wagmi/actions";
import type { Address } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { referralTypedData, tradingTypedData } from "./affiliate-authorization";
export { referralTypedData, tradingTypedData } from "./affiliate-authorization";

export class AffiliateIdError extends Error {}

type AffiliateStep = "affiliate-sign" | "affiliate-submit" | "trading-sign" | "trading-submit";
interface AffiliateOptions {
  config: Config;
  chainId: number;
  payer: Address;
  affiliateId: string;
  rollup: Address;
  assertCurrent: () => void;
  onProgress: (step: AffiliateStep) => void;
  tradingEnabled?: boolean;
  onTradingEnabled?: (expiresAt: number) => void;
  onTradingExpired?: () => void;
}

export async function checkAffiliateAvailability(chainId: number, payer: Address, affiliateId: string): Promise<boolean> {
  const params = new URLSearchParams({ chainId: String(chainId), address: payer, code: affiliateId });
  const response = await fetch(`/api/perps-referral?${params}`, { cache: "no-store", signal: withTimeout() });
  const value: unknown = await response.json().catch(() => null);
  if (!response.ok || !value || typeof value !== "object" || !("registered" in value) || typeof value.registered !== "boolean") throw new Error("Could not check your Affiliate ID. Please try again.");
  const creator = "creatorAddress" in value && typeof value.creatorAddress === "string" ? value.creatorAddress.toLowerCase() : "";
  const created = "createdCode" in value && typeof value.createdCode === "string" ? value.createdCode.toUpperCase() : "";
  if (created && created !== affiliateId.toUpperCase()) throw new AffiliateIdError(`This wallet already has Affiliate ID ${created}.`);
  if (value.registered && creator !== payer.toLowerCase()) throw new AffiliateIdError("This Affiliate ID is no longer available. Edit your Affiliate ID and try again.");
  // A new registration can reach the wallet record before the code index.
  return value.registered || created === affiliateId.toUpperCase();
}

async function sendAuthorization(body: Record<string, unknown>): Promise<{ status: number; code?: string; error?: string }> {
  const response = await fetch("/api/perps-referral", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: withTimeout() });
  const result: unknown = await response.json().catch(() => null);
  if (response.ok) {
    if (!result || typeof result !== "object" || !("success" in result) || result.success !== true)
      throw new Error("The Perps server did not confirm your request. Please try again.");
    return { status: 200 };
  }
  return { status: response.status, ...(result && typeof result === "object" && "code" in result && typeof result.code === "string" ? { code: result.code } : {}), ...(result && typeof result === "object" && "error" in result && typeof result.error === "string" ? { error: result.error } : {}) };
}

/** Register a session before requesting the referral signature. */
export async function createWorkspaceAffiliate({ config, chainId, payer, affiliateId, rollup, assertCurrent, onProgress, tradingEnabled = false, onTradingEnabled, onTradingExpired }: AffiliateOptions): Promise<void> {
  assertCurrent();
  if (getAccount(config).chainId !== chainId) await switchChain(config, { chainId });
  assertCurrent();
  const code = affiliateId.toUpperCase();
  const base = { chainId: String(chainId), address: payer };
  if (!tradingEnabled) {
    const session = privateKeyToAccount(generatePrivateKey());
    const timestamp = Date.now(), sessionExpiresAt = timestamp + 24 * 60 * 60 * 1000;
    onProgress("trading-sign");
    const signature = await signTypedData(config, { account: payer, ...tradingTypedData(chainId, rollup, payer, session.publicKey, sessionExpiresAt, timestamp) });
    assertCurrent();
    onProgress("trading-submit");
    const login = await sendAuthorization({ action: "login", ...base, sessionPublicKey: session.publicKey, sessionExpiresAt, timestamp, signature });
    if (login.status !== 200) throw new Error(login.error ?? "Could not register your session. Please try again.");
    assertCurrent();
    onTradingEnabled?.(sessionExpiresAt);
  }
  const timestamp = Date.now();
  onProgress("affiliate-sign");
  const signature = await signTypedData(config, { account: payer, ...referralTypedData(chainId, rollup, payer, code, timestamp) });
  assertCurrent();
  onProgress("affiliate-submit");
  const result = await sendAuthorization({ action: "create", ...base, code, timestamp, signature });
  if (result.status === 403 && result.code === "TRADING_NOT_ENABLED") onTradingExpired?.();
  if (result.status === 409) throw new AffiliateIdError("This Affiliate ID or wallet already has an Affiliate ID. Check your ID and try again.");
  if (result.status !== 200) throw new Error(result.error ?? "Could not create your Affiliate ID. Please try again.");
  assertCurrent();
}
