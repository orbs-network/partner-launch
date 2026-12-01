/** Spot periods use the same labels and `range` URL parameter as Perps. */
export const spotAnalyticsRanges = {
  "24h": { label: "Past 24 hours", days: 1 },
  "7d": { label: "Past 7 days", days: 7 },
  "30d": { label: "Past 1 month", days: 30 },
  "90d": { label: "Past 3 months", days: 90 },
} as const;
export type SpotAnalyticsRange = keyof typeof spotAnalyticsRanges;

export function parseSpotAnalyticsRange(value: string | null): SpotAnalyticsRange {
  return value !== null && Object.hasOwn(spotAnalyticsRanges, value) ? value as SpotAnalyticsRange : "30d";
}
