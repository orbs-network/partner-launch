import { withTimeout } from "../../lib/abort-signal.js";
const catalogCache = new Map<string, { expires: number; entries: [string, string][] }>();
// Outlive the five-minute analytics refresh so polling does not reload status.
const CATALOG_TTL_MS = 10 * 60_000;
export const SPOT_ORDER_SINK = "https://order-sink-v2.orbs.network";
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const address = (value: unknown): value is string => typeof value === "string" && /^0x[0-9a-f]{40}$/i.test(value) && !/^0x0{40}$/i.test(value);
// The same aliases used by Orbs Explorer's partner catalog.
const aliases: Record<string, string> = { quick: "quickswap", spooky: "spookyswap", pancake: "pancakeswap", dragon: "dragonswap", spark: "sparkdex" };
const canonical = (value: string) => {
  const key = value.trim().replace(/-old-\d+$/i, "").toLowerCase();
  return aliases[key] ?? key;
};

async function fetchStatus(signal: AbortSignal): Promise<unknown> {
  const response = await fetch(`${SPOT_ORDER_SINK}/status`, { signal: withTimeout(signal), headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("Spot partner catalog is unavailable.");
  return response.json();
}

/** Resolve unambiguous chain and adapter pairs from the v2 exchange catalog. */
export async function partnerAdapters(partnerId: string, signal: AbortSignal): Promise<Map<string, string>> {
  signal.throwIfAborted();
  const cacheKey = canonical(partnerId);
  const cached = catalogCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) return new Map(cached.entries);
  const status = await fetchStatus(signal);
  if (!isRecord(status) || !Array.isArray(status.chains)) throw new Error("Spot partner catalog is unavailable.");
  const entries = new Map<string, string | null>();
  for (const chain of status.chains) {
    if (!isRecord(chain) || !Number.isSafeInteger(chain.chainId) || Number(chain.chainId) <= 0 || !Array.isArray(chain.exchanges)) throw new Error("Spot partner catalog is unavailable.");
    for (const exchange of chain.exchanges) {
      if (!isRecord(exchange) || typeof exchange.name !== "string" || !address(exchange.address)) continue;
      const key = `${chain.chainId}:${exchange.address.toLowerCase()}`;
      const id = canonical(exchange.name);
      entries.set(key, entries.has(key) && entries.get(key) !== id ? null : id);
    }
  }
  const result = [...entries].filter((entry): entry is [string, string] => entry[1] === cacheKey);
  if (signal.aborted) throw signal.reason;
  if (catalogCache.size >= 100) catalogCache.delete(catalogCache.keys().next().value!);
  catalogCache.set(cacheKey, { expires: Date.now() + CATALOG_TTL_MS, entries: result });
  return new Map(result);
}
