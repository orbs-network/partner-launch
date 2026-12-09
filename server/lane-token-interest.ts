import { parseUnits } from "viem";
import { marketToken } from "../src/lib/market-token.js";
import { record } from "../src/features/perps-analytics/history.js";
import { readBoundedJson } from "./bounded-json.js";

function decimal(value: unknown, precision: number) {
  if (typeof value !== "string" || !/^-?\d{1,64}(\.\d+)?$/.test(value) || (value.split(".")[1]?.length ?? 0) > precision)
    throw new Error("Invalid position or price");
  return parseUnits(value, precision);
}

function symbolOf(value: unknown) {
  if (typeof value !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_./-]{0,63}$/.test(value)) throw new Error("Invalid market symbol");
  return value;
}

function venueMarket(value: unknown) {
  const market = record(value);
  if (typeof market.venue !== "string" || typeof market.venueSymbol !== "string") throw new Error("Incomplete venue market");
  return JSON.stringify([market.venue, symbolOf(market.symbol), market.venueSymbol]);
}

/** Price the complete current lane head with one bulk mark request. Quantities are absolute on each side. */
export async function laneTokenInterest(partnerId: string, chainId: number, signal: AbortSignal) {
  const lane = `${partnerId}:${chainId}`;
  const headers = { Accept: "application/json", "X-Partner-ID": partnerId, "X-Chain-ID": String(chainId), "X-Partner-Chain-Key": lane };
  async function read(path: string, limit: number) {
    const response = await fetch("https://perps-api.orbs.network/api/" + path, { headers, signal, cache: "no-store", redirect: "error" });
    if (!response.ok) throw new Error("Current lane data unavailable");
    return record(await readBoundedJson(response, limit));
  }
  const head = await read("v1/state/head", 32 * 1024 * 1024);
  if (head.partnerChainKey !== lane || head.partnerId !== partnerId || String(head.chainId) !== String(chainId))
    throw new Error("Unexpected lane head");
  const markets = new Map<string, { token: string; quantity: bigint }>();
  function add(key: string, symbol: unknown, value: unknown) {
    const quantity = decimal(value, 8);
    if (!quantity) return;
    const total = markets.get(key)?.quantity ?? 0n;
    markets.set(key, { token: marketToken(symbolOf(symbol)), quantity: total + (quantity < 0n ? -quantity : quantity) });
  }
  const multi = head.schemaVersion === 2;
  if (multi) {
    const { aggregates } = record(head.multiVenueState);
    if (!Array.isArray(aggregates)) throw new Error("Missing venue aggregates");
    for (const row of aggregates) {
      const { market, grossQuantity } = record(row);
      add(venueMarket(market), record(market).symbol, grossQuantity);
    }
  } else {
    if ((head.schemaVersion !== undefined && head.schemaVersion !== 1) || !Array.isArray(head.users)) throw new Error("Unsupported lane snapshot");
    for (const user of head.users) {
      const { positions } = record(user);
      if (positions === null) continue; // Go encodes an empty position slice as null.
      if (!Array.isArray(positions)) throw new Error("Missing user positions");
      for (const item of positions) {
        const { symbol, positionAmt } = record(item);
        add(symbolOf(symbol), symbol, positionAmt);
      }
    }
  }
  if (!markets.size) return [];
  const data = await read(multi ? "v2/market-data" : "v1/prices", 4 * 1024 * 1024);
  const marks = multi ? data.markets : data.prices;
  if (!Array.isArray(marks)) throw new Error("Missing mark prices");
  const totals = new Map<string, bigint>();
  for (const item of marks) {
    const mark = record(item);
    const key = multi ? venueMarket(mark.market) : symbolOf(mark.symbol);
    const position = markets.get(key);
    if (!position) continue;
    const price = decimal(multi ? mark.markPrice : mark.priceDecimal, 18);
    if (price <= 0n || (multi && mark.status !== "fresh")) throw new Error("Missing current price");
    totals.set(position.token, (totals.get(position.token) ?? 0n) + position.quantity * price);
    markets.delete(key);
  }
  if (markets.size) throw new Error("Unpriced open positions");
  return [...totals].sort(([a,x],[b,y]) => x === y ? a.localeCompare(b) : x > y ? -1 : 1)
    .slice(0, 5).map(([token, amount]) => ({ token, usd: Number(amount / 10n ** 20n) / 1e6 }));
}
