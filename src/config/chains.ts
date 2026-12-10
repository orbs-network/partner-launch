import {
  base,
  mainnet,
  monad,
  optimism,
  plasma,
  polygon,
  robinhood,
  sei,
  sonic,
} from "viem/chains";
import { http } from "wagmi";
import type { Chain } from "viem";

import { RPC_TIMEOUT_MS } from "./rpc-timeout.js";
import { supportedChains } from "./supported-chains.js";
export { supportedChains, perpsNetworkOptions, selectablePerpsChains, isSelectablePerpsChain, selectablePerpsChainId, chainById } from "./supported-chains.js";

/**
 * Every network the wallet connection accepts. Ethereum and Optimism are not
 * trading networks, but keeping them avoids network-switch prompts when a
 * wallet on one of them connects to log in or sign a message.
 */
export const walletChains = [...supportedChains, mainnet, optimism] as const;

/** Names saved in terms signatures before they were aligned with partner-config. */
export const legacyChainNames: Record<number, readonly string[]> = {
  42161: ["Arbitrum"],
  56: ["BNB Chain"],
  [sei.id]: [sei.name],
  [robinhood.id]: [robinhood.name],
  [sonic.id]: [sonic.name],
  [monad.id]: [monad.name],
  [plasma.id]: [plasma.name],
  [base.id]: [base.name],
  [polygon.id]: [polygon.name],
};

export const chainLogo = (id: number) =>
  `/chain-logos/${id}.${({ 137: "png", 143: "png", 146: "png", 4663: "jpg" } as Record<number, string>)[id] ?? "svg"}`;
export const getTransport = (chain: Chain) =>
  http(`/api/rpc?chainId=${chain.id}`, { timeout: RPC_TIMEOUT_MS, retryCount: 1, batch: { batchSize: 50, wait: 10 } });
