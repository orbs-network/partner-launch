const DAY = 86_400_000;
export const analyticsRanges = {
  "24h": { label: "Past 24 hours", short: "1D", milliseconds: DAY },
  "7d": { label: "Past 7 days", short: "7D", milliseconds: 7 * DAY },
  "30d": { label: "Past 1 month", short: "1M", milliseconds: 30 * DAY },
  "90d": { label: "Past 3 months", short: "3M", milliseconds: 90 * DAY },
  "365d": { label: "Past year", short: "1Y", milliseconds: 365 * DAY },
} as const;
export const selectableAnalyticsRanges = ["24h", "7d", "30d", "90d"] as const;

type Preset = keyof typeof analyticsRanges;
export type AnalyticsRange = Preset | `${string}..${string}`;

export function isPreset(value: string): value is Preset {
  return Object.hasOwn(analyticsRanges, value);
}

export function isAnalyticsRange(value: string, now = Date.now()): value is AnalyticsRange {
  if (isPreset(value)) return true;
  if (!/^\d{4}-\d\d-\d\d\.\.\d{4}-\d\d-\d\d$/.test(value)) return false;
  const [first, last] = value.split("..");
  const start = Date.parse(first), end = Date.parse(last);
  return start >= 0 && end >= start && end <= now && end - start < 365 * DAY
    && new Date(start).toISOString().startsWith(first) && new Date(end).toISOString().startsWith(last);
}

export function parseAnalyticsRange(value: string | null): AnalyticsRange {
  return value && isAnalyticsRange(value) ? value : "30d";
}

export function analyticsWindow(range: AnalyticsRange, now: number) {
  if (isPreset(range)) {
    const duration = analyticsRanges[range].milliseconds;
    return { start: now - duration, end: now, days: duration / DAY };
  }
  const [start, last] = range.split("..").map(Date.parse);
  return { start, end: Math.min(last + DAY - 1, now), days: (last - start) / DAY + 1 };
}
