import { useQuery } from "@tanstack/react-query";
import type { AnalyticsRange as Range } from "@/lib/analytics-range";

export interface AnalyticsSource<T> {
  key: readonly unknown[];
  read: (range: Range, signal: AbortSignal) => Promise<T>;
  staleTime: number;
  retry?: (attempt: number, error: Error) => boolean;
  scopeNote?: (data: T) => string | undefined;
}

export function usePeriodData<T>(source: AnalyticsSource<T>, range: Range) {
  return useQuery({
    queryKey: [...source.key, range],
    queryFn: ({ signal }) => source.read(range, signal),
    staleTime: source.staleTime, refetchInterval: 60_000, retry: source.retry ?? 1,
  });
}
