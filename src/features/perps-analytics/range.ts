export const analyticsRanges = {
  "24h": { label: "Past 24 hours", milliseconds: 86_400_000 },
  "7d": { label: "Past 7 days", milliseconds: 7 * 86_400_000 },
  "30d": { label: "Past 1 month", milliseconds: 30 * 86_400_000 },
  "90d": { label: "Past 3 months", milliseconds: 90 * 86_400_000 },
} as const;
export type PerpsAnalyticsRange = keyof typeof analyticsRanges;

export function parsePerpsAnalyticsRange(value: string | null): PerpsAnalyticsRange {
  return value === "24h" || value === "7d" || value === "30d" || value === "90d" ? value : "30d";
}
