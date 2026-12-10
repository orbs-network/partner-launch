import { trackOperation } from "../../lib/telemetry/analytics.js";
import { readPerpsLookup } from "./perps-lookup.js";
import type { QueryClient } from "@tanstack/react-query";
import type { Config } from "wagmi";
import { getAccount, signTypedData, switchChain } from "wagmi/actions";
import type { Address } from "viem";
import { readRegistrationConfig, signSubpartnerRegistration, SUBPARTNER_CHAIN_ID } from "./subpartner-registration";
import { isGeneratedDexId, validateAffiliateId } from "./affiliate-id";
import { registrationTarget } from "./deposit-target-query";
import { existingAffiliateOptions } from "./existing-affiliate-query";
export { referralTypedData, tradingTypedData } from "./affiliate-authorization";

export class AffiliateIdError extends Error {}

export async function checkAffiliateAvailability(queryClient: QueryClient, chainId: number, payer: Address, affiliateId: string): Promise<boolean> {
  const invalid = validateAffiliateId(affiliateId);
  if (invalid) throw new AffiliateIdError(invalid);
  const options = existingAffiliateOptions(payer);
  const owned = await queryClient.fetchQuery(options);
  const code = affiliateId.toUpperCase();
  if (owned && owned !== code) throw new AffiliateIdError(`This wallet already has Dex ID ${owned}.`);
  if (owned || isGeneratedDexId(code)) return owned === code;

  // A legacy custom ID also needs a code-specific availability check.
  const params = new URLSearchParams({ chainId: String(chainId), id: code });
  const value = await readPerpsLookup(`/api/perps-status?${params}`, "Could not check your Dex ID. Please try again.");
  if (!value || typeof value !== "object" || !("registered" in value) || typeof value.registered !== "boolean") throw new Error("Could not check your Dex ID. Please try again.");
  const creator = "creatorAddress" in value && typeof value.creatorAddress === "string" ? value.creatorAddress.toLowerCase() : "";
  if (value.registered && creator !== payer.toLowerCase()) throw new AffiliateIdError("This Dex ID is no longer available. Start a new workspace or contact support.");
  if (value.registered) queryClient.setQueryData(options.queryKey, code);
  return value.registered;
}

export async function signWorkspaceSubpartner(queryClient: QueryClient, config: Config, payer: Address, fee: number, assertCurrent: () => void, code?: string, onPrompt?: (stage: "switching" | "signing") => void) {
  const target = await registrationTarget(queryClient, SUBPARTNER_CHAIN_ID);
  const lane = readRegistrationConfig({ chainId: target.chainId, contractAddress: target.rollup });
  assertCurrent();
  if (getAccount(config).chainId !== lane.chainId) {
    onPrompt?.("switching");
    await trackOperation("registration-network-switch", "wallet", { product: "perps", chainId: lane.chainId, walletAddress: payer },
      () => switchChain(config, { chainId: lane.chainId }));
  }
  assertCurrent();
  onPrompt?.("signing");
  const registration = await signSubpartnerRegistration(lane, payer, fee, data => trackOperation("workspace-signature", "wallet",
    { product: "perps", chainId: lane.chainId, walletAddress: payer, partnerId: code }, () => signTypedData(config, { account: payer, ...data })), code);
  assertCurrent();
  return registration;
}
