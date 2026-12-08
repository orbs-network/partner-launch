import type { TraderMetrics } from "../src/features/perps-analytics/trader-metrics.js";
import type { TraderDay } from "./trader-metric-query.js";

const dayMs = 86_400_000;
export function summarizeTraders(start: number, end: number, activity: TraderDay[], firsts: Map<string, number>): TraderMetrics {
  const byDay = new Map<number, Map<string, Set<string>>>();
  const byToken = new Map<string, Set<string>>();
  const volumes = new Map<string, number>();
  for (const { day, address, token, volume } of activity) {
    const wallets = byToken.get(token) ?? new Set<string>();
    byToken.set(token, wallets.add(address));
    const markets = byDay.get(day) ?? new Map<string, Set<string>>();
    byDay.set(day, markets);
    const daily = markets.get(token) ?? new Set<string>();
    markets.set(token, daily.add(address));
    const total = (volumes.get(address) ?? 0) + volume;
    if (!Number.isSafeInteger(total)) throw new Error("Invalid total volume");
    volumes.set(address, total);
  }
  const tokens = [...byToken.keys()].filter(Boolean).sort((a,b) => byToken.get(b)!.size - byToken.get(a)!.size || a.localeCompare(b)).slice(0,5);
  const newByDay = new Map<number, number>();
  let cumulative = 0;
  for (const first of firsts.values()) {
    if (first < start) cumulative++;
    else if (first <= end) {
      const day = Math.floor(first / dayMs) * dayMs;
      newByDay.set(day, (newByDay.get(day) ?? 0) + 1);
    }
  }
  const days: TraderMetrics["days"] = [];
  for (let timestamp = Math.floor(start / dayMs) * dayMs; timestamp <= end; timestamp += dayMs) {
    const markets = byDay.get(timestamp);
    const all = new Set<string>();
    let pairs = 0, otherPairs = 0;
    for (const [token, addresses] of markets ?? []) {
      pairs += addresses.size;
      if (!tokens.includes(token)) otherPairs += addresses.size;
      for (const address of addresses) all.add(address);
    }
    const share = (n: number) => pairs ? 100 * n / pairs : 0;
    const newUsers = newByDay.get(timestamp) ?? 0;
    cumulative += newUsers;
    days.push({ timestamp, unique: all.size, shares: tokens.map(t => share(markets?.get(t)?.size ?? 0)),
      otherShare: share(otherPairs), newUsers, cumulative });
  }
  const users = [...volumes].sort(([a,x],[b,y]) => y - x || a.localeCompare(b)).slice(0,1000)
    .map(([address, micros]) => ({ address, volume: micros / 1_000_000 }));
  return { days, tokens, users, totalUsers: volumes.size };
}
