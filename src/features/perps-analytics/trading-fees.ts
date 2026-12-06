import { count, record } from "./history.js";
import type { Activity } from "./analytics-details.js";

export interface RecordedFees { micros: number; trades: number }

export function readRecordedFees(micros: unknown, trades: unknown, executions: number): RecordedFees {
  const fees = { micros: count(micros), trades: count(trades) };
  if (fees.trades > executions || (!fees.trades && fees.micros)) throw new Error("Invalid fee coverage");
  return fees;
}

export function bucketFees(value: unknown, executions: number) {
  if (value === undefined) return undefined;
  const stats = record(value);
  return readRecordedFees(stats.sum, stats.count, executions);
}

export function summarizeTradingFees(activity: Activity) {
  let micros = 0, covered = 0;
  const points = activity.intervals.map(({ timestamp, trades, fees }) => {
    if (fees) {
      micros = count(micros + fees.micros);
      covered += fees.trades;
    }
    // Leave gaps where executions are missing fee data.
    const complete = trades !== undefined && trades === (fees?.trades ?? 0);
    return { timestamp, value: complete ? (fees?.micros ?? 0) / 1_000_000 : null };
  });
  if (covered > activity.trades) throw new Error("Invalid fee coverage");
  return { amount: covered || !activity.trades ? micros / 1_000_000 : null, covered, points };
}
