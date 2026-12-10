import { portalFetch } from "../../../lib/telemetry/portal-fetch.js";
import { withTimeout } from "../../../lib/abort-signal.js";
import { generateSpotAppId, isSpotAppIdCandidate } from "./app-id";

export async function getAvailableSpotAppId(name: string, signal?: AbortSignal): Promise<string> {
  const response = await portalFetch(`/api/spot-app-id-status?${new URLSearchParams({ name })}`, { cache: "no-store", signal: withTimeout(signal) });
  if (!response.ok) throw new Error("Couldn’t check Spot Dex IDs. Try again.");
  const data: unknown = await response.json();
  if (!data || typeof data !== "object" || !("appId" in data) || data.appId !== generateSpotAppId(name) ||
    !("availableId" in data) || !isSpotAppIdCandidate(data.appId, data.availableId)) throw new Error("Invalid Spot availability response.");
  return data.availableId;
}
