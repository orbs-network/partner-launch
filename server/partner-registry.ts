import { readBoundedJson } from "./bounded-json.js";
import { withTimeout } from "../src/lib/abort-signal.js";
const REGISTRY_URL = "https://perps-api.orbs.network/api/v1/partner-registry";
const MAX_REGISTRY_BYTES = 1024 * 1024;

export async function registryLanes(partnerId?: string, chainId?: number): Promise<unknown[]> {
  try {
    const url = new URL(REGISTRY_URL);
    if (partnerId) url.searchParams.set("partner", partnerId);
    if (chainId !== undefined) url.searchParams.set("chainId", String(chainId));
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: withTimeout(),
    });
    if (!response.ok) throw new Error("Registry unavailable");
    const payload = await readBoundedJson(response, MAX_REGISTRY_BYTES);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Invalid registry");
    const registry = payload as Record<string, unknown>;
    if (registry.schemaVersion !== 1 || !Array.isArray(registry.lanes)) throw new Error("Invalid registry");
    return registry.lanes;
  } catch {
    throw new Error("Partner registry is temporarily unavailable.");
  }
}

