import type { Address } from "viem";
import { verifyMessage } from "viem";
import type { Config } from "wagmi";
import { signMessage } from "wagmi/actions";
import { mockMode } from "./mode";

export async function signMockAction(config: Config, owner: Address, product: "spot" | "perps", action: string, dex: string, chainId: number) {
  if (!mockMode) throw new Error("Open mock mode to simulate this action.");
  const message = [
    "Orbs Partner Portal simulation only", "This message authorizes no payment, registration or transaction.",
    "Action: " + action, "Product: " + product, "DEX: " + dex, "Network: " + chainId,
    "Wallet: " + owner, "Nonce: " + crypto.randomUUID(),
  ].join("\n");
  const signature = await signMessage(config, { account: owner, message });
  if (!await verifyMessage({ address: owner, message, signature })) throw new Error("Sign with the connected wallet and try again.");
}
