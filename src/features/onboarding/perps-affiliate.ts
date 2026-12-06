import { fetchRead } from "../../lib/fetch-read.js";
import type { QueryClient } from "@tanstack/react-query";
import type { Config } from "wagmi";
import { getAccount, signTypedData, switchChain } from "wagmi/actions";
import type { Address } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { referralTypedData, tradingTypedData, type ReferralAuthorization } from "./affiliate-authorization";
import { isGeneratedDexId, validateAffiliateId } from "./affiliate-id";
import { existingAffiliateOptions } from "./existing-affiliate-query";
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
}

export async function checkAffiliateAvailability(queryClient: QueryClient, chainId: number, payer: Address, affiliateId: string): Promise<boolean> {
  const invalid = validateAffiliateId(affiliateId);
  if (invalid) throw new AffiliateIdError(invalid);
  const options = existingAffiliateOptions(payer, chainId);
  const owned = await queryClient.fetchQuery(options);
  const code = affiliateId.toUpperCase();
  if (owned && owned !== code) throw new AffiliateIdError(`This wallet already has Dex ID ${owned}.`);
  if (owned || isGeneratedDexId(code)) return owned === code;

  // A legacy custom ID also needs a code-specific availability check.
  const params = new URLSearchParams({ chainId: String(chainId), address: payer, code });
  const response = await fetchRead(`/api/perps-referral?${params}`, { cache: "no-store" });
  const value: unknown = await response.json().catch(() => null);
  if (!response.ok || !value || typeof value !== "object" || !("registered" in value) || typeof value.registered !== "boolean") throw new Error("Could not check your Dex ID. Please try again.");
  const creator = "creatorAddress" in value && typeof value.creatorAddress === "string" ? value.creatorAddress.toLowerCase() : "";
  const created = "createdCode" in value && typeof value.createdCode === "string" ? value.createdCode.toUpperCase() : "";
  if (created) queryClient.setQueryData(options.queryKey, created);
  if (created && created !== code) throw new AffiliateIdError(`This wallet already has Dex ID ${created}.`);
  if (value.registered && creator !== payer.toLowerCase()) throw new AffiliateIdError("This Dex ID is no longer available. Start a new workspace or contact support.");
  // A new registration can reach the wallet record before the code index.
  if (value.registered) queryClient.setQueryData(options.queryKey, code);
  return value.registered || created === code;
}

async function sendAuthorization(body: Record<string, unknown>): Promise<{ status: number; error?: string }> {
  const response = await fetch("/api/perps-referral", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result: unknown = await response.json().catch(() => null);
  if (response.ok) {
    if (!result || typeof result !== "object" || !("success" in result) || result.success !== true)
      throw new Error("The Perps server did not confirm your request. Please try again.");
    return { status: 200 };
  }
  return { status: response.status, ...(result && typeof result === "object" && "error" in result && typeof result.error === "string" ? { error: result.error } : {}) };
}

/** Register a session before requesting the referral signature. */
export async function signWorkspaceReferral({ config, chainId, payer, affiliateId, rollup, assertCurrent, onProgress, tradingEnabled = false, onTradingEnabled }: AffiliateOptions): Promise<ReferralAuthorization> {
  assertCurrent();
  const invalid = validateAffiliateId(affiliateId);
  if (invalid) throw new AffiliateIdError(invalid);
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
  return { timestamp, signature };
}
