import { intervalHistogram } from "./history.js";
import { analyticsWindow } from "../../lib/analytics-range.js";
import { type PerpsAnalyticsRange } from "./range.js";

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

export function dailyTradeAggregations(now: number) {
  const day = 86_400_000;
  return {
    day: { filter: { range: { timestamp: { gte: now - day, lte: now } } }, aggs: { amount: { sum: { field: "positionUsdMicros" } } } },
    priorDay: { filter: { range: { timestamp: { gte: now - 2 * day, lt: now - day } } } },
  };
}

export function comparisonQuery(now: number, range: PerpsAnalyticsRange) {
  const { start, end } = analyticsWindow(range, now);
  const duration = end - start;
  return {
    previousPeriod: { filter: { bool: { filter: [executedTrades, { range: { timestamp: { gte: start - duration, lt: start } } }] } },
      aggs: { amount: { sum: { field: "positionUsdMicros" } } } },
    totalDeposits: flow("deposit", "depositKind"),
    totalWithdrawals: flow("withdrawal", "withdrawalKind"),
  };
}

export function activityQuery(now: number, range: PerpsAnalyticsRange) {
  const { start, end } = analyticsWindow(range, now);
  return {
    filter: { range: { timestamp: { gte: start, lte: end } } },
    aggs: {
      trades: { filter: executedTrades, aggs: {
        amount: { sum: { field: "positionUsdMicros" } },
        users: { cardinality: { field: "user.keyword", precision_threshold: 40_000 } },
        intervals: {
          date_histogram: intervalHistogram(now, range),
          aggs: { amount: { sum: { field: "positionUsdMicros" } }, fees: { stats: { field: "feeMicros" } } },
        },
        tradeMarkets: { terms: { field: "symbol.keyword", size: 5, show_term_doc_count_error: true }, aggs: {
          intervals: { date_histogram: intervalHistogram(now, range) },
        } },
        markets: { terms: { field: "symbol.keyword", order: { amount: "desc" }, size: 5 }, aggs: {
          intervals: { date_histogram: intervalHistogram(now, range), aggs: { amount: { sum: { field: "positionUsdMicros" } } } },
          amount: { sum: { field: "positionUsdMicros" } },
          users: { cardinality: { field: "user.keyword", precision_threshold: 40_000 } },
        } },
      } },
      flows: { date_histogram: intervalHistogram(now, range), aggs: {
        deposits: flow("deposit", "depositKind"), withdrawals: flow("withdrawal", "withdrawalKind"),
      } },
      deposits: flow("deposit", "depositKind"),
      withdrawals: flow("withdrawal", "withdrawalKind"),
      liquidations: { filter: { bool: { filter: [term("eventType", "liquidation"), success, { exists: { field: "positionUsdMicros" } }] } } },
    },
  };
}
