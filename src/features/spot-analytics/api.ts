import { portalFetch } from "../../lib/telemetry/portal-fetch.js";
import { analyticsWindow, isAnalyticsRange, type AnalyticsRange } from "../../lib/analytics-range.js";
import { withTimeout } from "../../lib/abort-signal.js";
import { partnerAdapters, SPOT_ORDER_SINK } from "./catalog";

const PAGE_SIZE = 100;
const MAX_PAGES = 100;
export class SpotAnalyticsError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
export interface SpotOrderRef { hash: string; chainId: number; adapter: string }
export interface SpotOrder extends SpotOrderRef { mayHaveFills: boolean; timestamp: string; status: string; displayStatus?: string; orderValueUsd: number | null }
export interface SpotAnalyticsData { orders: SpotOrder[]; window: ReturnType<typeof analyticsWindow>; updatedAt: number }
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

function parseOrder(raw: unknown, adapter: string): SpotOrder | null {
  if (!record(raw) || typeof raw.hash !== "string" || !record(raw.metadata) || typeof raw.metadata.status !== "string" ||
      !record(raw.order) || !record(raw.order.witness)) throw new SpotAnalyticsError("Spot analytics returned an invalid order.", 502);
  const chainId = Number(raw.order.witness.chainId ?? raw.order.witness.chainid);
  if (!Number.isSafeInteger(chainId) || chainId <= 0) throw new SpotAnalyticsError("Spot analytics returned an invalid network.", 502);
  if (typeof raw.timestamp !== "string" || !Number.isFinite(Date.parse(raw.timestamp))) return null;
  const amount = raw.totalUSDAmount;
  const parsed = typeof amount === "string" && /^\d+(?:\.\d+)?$/.test(amount) ? Number(amount) : NaN;
  const summary = raw.metadata.chunkSummary;
  const mayHaveFills = !record(summary) || summary.success !== 0;
  return { hash: raw.hash, chainId, adapter, mayHaveFills, timestamp: raw.timestamp, status: raw.metadata.status, ...(typeof raw.metadata.displayOnlyStatus === "string" ? { displayStatus: raw.metadata.displayOnlyStatus } : {}), orderValueUsd: Number.isFinite(parsed) ? parsed : null };
}

export async function fetchSpotAnalytics(partnerId: string, range: AnalyticsRange | "all", signal: AbortSignal, chain?: number, catalog?: Map<string, string>): Promise<SpotAnalyticsData> {
  if (!/^[\p{L}\p{M}\p{N}_-]{1,80}$/u.test(partnerId) || (range !== "all" && !isAnalyticsRange(range))) throw new SpotAnalyticsError("Choose a valid partner and time range.", 400);
  const adapters = catalog ?? await partnerAdapters(partnerId, signal);
  if (!adapters.size) throw new SpotAnalyticsError("This partner is not available in Spot order history yet.", 404);
  const scopedPairs = [...adapters.keys()].filter(key => chain === undefined || key.startsWith(`${chain}:`));
  const addresses = [...new Set(scopedPairs.map(key => key.split(":")[1]))];
  const now = Date.now();
  const window = range === "all" ? { start: 0, end: now, days: Math.ceil(now / 86_400_000) } : analyticsWindow(range, now);
  const { start, end } = window;
  const byAdapter: SpotOrder[][] = new Array(addresses.length);
  let nextAdapter = 0;
  async function worker() {
    while (nextAdapter < addresses.length) {
      const index = nextAdapter++;
      const adapter = addresses[index];
      const result: SpotOrder[] = [];
      let previous = Infinity;
      let ordered = true;
      for (let page = 1; page <= MAX_PAGES; page++) {
        const url = new URL(`${SPOT_ORDER_SINK}/orders`);
        url.search = new URLSearchParams({ exchange: adapter, ...(chain === undefined ? {} : { chainId: String(chain) }), view: "list", limit: String(PAGE_SIZE), page: String(page) }).toString();
        const response = await portalFetch(url, { signal: withTimeout(signal), headers: { Accept: "application/json" } });
        if (!response.ok) throw new SpotAnalyticsError("Spot order history is temporarily unavailable.", response.status);
        const value: unknown = await response.json();
        if (!record(value) || !Array.isArray(value.orders) || value.orders.length > PAGE_SIZE) throw new SpotAnalyticsError("Spot analytics returned an invalid response.", 502);
        for (const raw of value.orders) {
          if (!record(raw) || typeof raw.exchangeAdapter !== "string" || raw.exchangeAdapter.toLowerCase() !== adapter) throw new SpotAnalyticsError("Spot analytics returned orders outside this partner scope.", 502);
          const order = parseOrder(raw, adapter);
          if (!order) {
            if (range === "all") throw new SpotAnalyticsError("Incomplete Spot order history.", 502);
            continue;
          }
          const time = Date.parse(order.timestamp);
          if (time > previous) ordered = false;
          previous = time;
          if (time >= start && time <= end && (chain === undefined || chain === order.chainId) && adapters.has(`${order.chainId}:${adapter}`)) result.push(order);
        }
        if (value.orders.length < PAGE_SIZE || (ordered && previous < start)) break;
        if (page === MAX_PAGES) throw new SpotAnalyticsError("This time range has too many orders to load. Choose a shorter range.", 422);
      }
      byAdapter[index] = result;
    }
  }
  // Two workers keep concurrency bounded while avoiding an adapter waterfall.
  await Promise.all(Array.from({ length: Math.min(2, addresses.length) }, () => worker()));
  const unique = new Map<string, SpotOrder>();
  for (const order of byAdapter.flat()) {
    const key = `${order.chainId}:${order.hash.toLowerCase()}`;
    if (!unique.has(key)) unique.set(key, order);
  }
  return { orders: [...unique.values()].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp)), window, updatedAt: now };
}
