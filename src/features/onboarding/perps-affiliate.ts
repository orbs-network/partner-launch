import type { Config } from "wagmi";
import { getAccount, signTypedData, switchChain } from "wagmi/actions";
import { sha256, stringToHex, type Address } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const loginTypes = { Login: [
  { name: "partnerChainKeyHash", type: "bytes32" }, { name: "user", type: "address" },
  { name: "sessionPublicKey", type: "string" }, { name: "sessionExpiresAt", type: "uint256" }, { name: "timestamp", type: "uint256" },
] } as const;
const referralTypes = { CreateReferralCode: [
  { name: "user", type: "address" }, { name: "partnerId", type: "string" }, { name: "code", type: "string" }, { name: "timestamp", type: "uint256" },
] } as const;
type AffiliateStep = "affiliate-sign" | "affiliate-submit" | "trading-sign" | "trading-submit";
interface AffiliateOptions { config: Config; chainId: number; payer: Address; affiliateId: string; rollup: Address; assertCurrent: () => void; onProgress: (step: AffiliateStep) => void; tradingEnabled?: boolean; onTradingEnabled?: () => void }

export function referralTypedData(chainId: number, rollup: Address, payer: Address, code: string, timestamp: number) {
  return { domain: { name: "ProtocolTEE", version: "1", chainId: BigInt(chainId), verifyingContract: rollup }, types: referralTypes, primaryType: "CreateReferralCode", message: { user: payer, partnerId: "global", code, timestamp: BigInt(timestamp) } } as const;
}

export function tradingTypedData(chainId: number, rollup: Address, payer: Address, publicKey: string, expiresAt: number, timestamp: number) {
  return { domain: { name: "ProtocolTEE", version: "1", chainId: BigInt(chainId), verifyingContract: rollup }, types: loginTypes, primaryType: "Login", message: { partnerChainKeyHash: sha256(stringToHex(`partner_chain:global:${chainId}`)), user: payer, sessionPublicKey: publicKey, sessionExpiresAt: BigInt(expiresAt), timestamp: BigInt(timestamp) } } as const;
}

export async function checkAffiliateAvailability(chainId: number, payer: Address, affiliateId: string): Promise<boolean> {
  const params = new URLSearchParams({ chainId: String(chainId), address: payer, code: affiliateId });
  const response = await fetch(`/api/perps-referral?${params}`, { cache: "no-store", signal: AbortSignal.timeout(12_000) });
  const value: unknown = await response.json().catch(() => null);
  if (!response.ok || !value || typeof value !== "object" || !("registered" in value) || typeof value.registered !== "boolean") throw new Error("Could not check your affiliate ID. Please try again.");
  const creator = "creatorAddress" in value && typeof value.creatorAddress === "string" ? value.creatorAddress.toLowerCase() : "";
  const created = "createdCode" in value && typeof value.createdCode === "string" ? value.createdCode.toUpperCase() : "";
  if (created && created !== affiliateId.toUpperCase()) throw new Error(`This wallet already has affiliate ID ${created.toLowerCase()}. Go back to Affiliate ID and use it for this workspace.`);
  if (created && !value.registered) throw new Error("Your existing affiliate ID could not be verified. Please try again.");
  if (value.registered && creator !== payer.toLowerCase()) throw new Error("This affiliate ID is no longer available. Contact the team before retrying this setup.");
  return value.registered;
}

async function sendAuthorization(body: Record<string, unknown>): Promise<{ status: number; code?: string; error?: string }> {
  const response = await fetch("/api/perps-referral", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
  const result: unknown = await response.json().catch(() => null);
  if (response.ok && result && typeof result === "object" && "success" in result && result.success === true) return { status: response.status };
  return { status: response.status, ...(result && typeof result === "object" && "code" in result && typeof result.code === "string" ? { code: result.code } : {}), ...(result && typeof result === "object" && "error" in result && typeof result.error === "string" ? { error: result.error } : {}) };
}

/** Register a session before requesting the referral signature. */
export async function createWorkspaceAffiliate({ config, chainId, payer, affiliateId, rollup, assertCurrent, onProgress, tradingEnabled = false, onTradingEnabled }: AffiliateOptions): Promise<void> {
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
    onTradingEnabled?.();
  }
  const timestamp = Date.now();
  onProgress("affiliate-sign");
  const signature = await signTypedData(config, { account: payer, ...referralTypedData(chainId, rollup, payer, code, timestamp) });
  assertCurrent();
  onProgress("affiliate-submit");
  const result = await sendAuthorization({ action: "create", ...base, code, timestamp, signature });
  if (result.status !== 200) throw new Error(result.status === 409 ? "This affiliate ID or wallet already has a code. Check your workspace before retrying." : result.error ?? "Could not create your affiliate ID. Please try again.");
  assertCurrent();
}
