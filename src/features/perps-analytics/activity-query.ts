import { analyticsRanges, type PerpsAnalyticsRange } from "./range.js";

const term = (field: string, value: string) => ({ term: { [`${field}.keyword`]: value } });
const success = { terms: { "status.keyword": ["tee_success", "rolled_up"] } };

export const executedTrades = { bool: {
  filter: [success, { exists: { field: "positionUsdMicros" } }],
  should: [
    term("eventType", "fill_order"),
    { bool: { filter: [term("eventType", "create_order"), term("orderType", "MARKET")] } },
    { bool: { filter: [term("eventType", "close_order"), term("orderType", "MARKET"), { term: { hedgeSuccess: true } }] } },
  ], minimum_should_match: 1,
} };

function flow(event: string, kind: string) {
  return { filter: { bool: { filter: [term("eventType", event), success, term(kind, "user"), { exists: { field: "amountMicros" } }] } },
    aggs: { amount: { sum: { field: "amountMicros" } } } };
}

export function activityQuery(now: number, range: PerpsAnalyticsRange) {
  return {
    filter: { range: { timestamp: { gte: now - analyticsRanges[range].milliseconds, lte: now } } },
    aggs: {
      trades: { filter: executedTrades, aggs: {
        amount: { sum: { field: "positionUsdMicros" } },
        users: { cardinality: { field: "user.keyword", precision_threshold: 40_000 } },
        markets: { terms: { field: "symbol.keyword", order: { amount: "desc" }, size: 5 }, aggs: {
          amount: { sum: { field: "positionUsdMicros" } },
          users: { cardinality: { field: "user.keyword", precision_threshold: 40_000 } },
        } },
      } },
      deposits: flow("deposit", "depositKind"),
      withdrawals: flow("withdrawal", "withdrawalKind"),
      liquidations: { filter: { bool: { filter: [term("eventType", "liquidation"), success, { exists: { field: "positionUsdMicros" } }] } } },
    },
  };
}
