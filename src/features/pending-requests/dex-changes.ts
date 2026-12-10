import { portalFetch } from "../../lib/telemetry/portal-fetch.js";
import { withTimeout } from "@/lib/abort-signal";

export interface DexChange { id: string; title: string; description: string; date: string }

export async function fetchDexChanges(product: "spot" | "perps", signal: AbortSignal): Promise<DexChange[]> {
  const response = await portalFetch(`/api/dex-changes?${new URLSearchParams({ product })}`, { signal: withTimeout(signal), cache: "no-store" });
  if (!response.ok) throw new Error("DEX changes are unavailable. Try again.");
  const body: unknown = await response.json();
  if (!body || typeof body !== "object" || !("changes" in body) || !Array.isArray(body.changes) || !body.changes.every((item: unknown) =>
    item && typeof item === "object" && "id" in item && typeof item.id === "string" && "title" in item && typeof item.title === "string" &&
    "description" in item && typeof item.description === "string" && "date" in item && typeof item.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.date))) throw new Error("DEX changes could not be read.");
  return body.changes as DexChange[];
}
