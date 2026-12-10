import { arbitrum, base, bsc, polygon, sonic, monad, sei, plasma, robinhood } from "viem/chains";

// Supported onboarding networks remain separate from live partner lanes.
// Preserve names because the terms signature includes them.
export const supportedChains = [
  { ...arbitrum, name: "Arbitrum One" },
  { ...base, name: "Base" },
  { ...bsc, name: "BNB Smart Chain" },
  { ...polygon, name: "Polygon" },
  { ...sonic, name: "Sonic" },
  { ...monad, name: "Monad" },
  { ...sei, name: "Sei Network" },
  { ...plasma, name: "Plasma" },
  { ...robinhood, name: "Robinhood Chain" },
] as const;

// Historical networks keep their metadata for saved setups and signature verification.
export const perpsNetworkOptions = supportedChains.filter(chain =>
  chain.id !== plasma.id && chain.id !== monad.id && chain.id !== sonic.id);
export const isSelectablePerpsChain = (id: number | undefined) => id === arbitrum.id;
export const selectablePerpsChains = perpsNetworkOptions.filter(chain => isSelectablePerpsChain(chain.id));
export const selectablePerpsChainId = (ids: readonly number[]) =>
  ids.length === 1 && isSelectablePerpsChain(ids[0]) ? ids[0] : undefined;

export const chainById = (id: number | null) => supportedChains.find(chain => chain.id === id);
