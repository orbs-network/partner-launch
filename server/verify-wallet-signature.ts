import { createPublicClient, http, verifyMessage, type Address, type Hex } from "viem";
import { mainnet, optimism } from "viem/chains";
import { supportedChains } from "../src/config/supported-chains.js";
import { rpcUrl } from "./rpc-config.js";

/** Legacy proofs have no chain field. Check supported chains without changing signed bytes. */
export async function verifyWalletMessage(address: Address, message: string, signature: Hex, chainId?: number): Promise<boolean> {
  try { if (await verifyMessage({ address, message, signature })) return true; } catch { /* Try contract wallets. */ }
  if (!process.env.RPC_URL) return false;
  const results = await Promise.all([...supportedChains, mainnet, optimism].filter(chain => chainId === undefined || chain.id === chainId).map(async chain => {
    try {
      const client = createPublicClient({ chain, transport: http(rpcUrl(chain.id), { timeout: 8_000, retryCount: 0 }) });
      if (await client.getChainId() !== chain.id) return false;
      return await client.verifyMessage({ address, message, signature });
    } catch { return false; }
  }));
  return results.some(Boolean);
}
