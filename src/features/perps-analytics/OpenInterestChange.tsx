import { portalFetch } from "../../lib/telemetry/portal-fetch.js";
import { useQuery } from "@tanstack/react-query";
import { withTimeout } from "@/lib/abort-signal";
import { ANALYTICS_BI_URL } from "./api";
import { readInterest24hAgo } from "./interest-comparison";
import { DailyChange } from "@/components/DailyChange";
import { Skeleton } from "@/components/ui/skeleton";

export function OpenInterestChange({ amount, previous, scope, asOf }: {
  amount: number | null; previous?: number | null;
  scope?: { partnerId: string; chainIds: string[] }; asOf?: number;
}) {
  const query = useQuery({
    queryKey: ["platform-interest-24h", scope, asOf],
    enabled: !!scope && asOf != null && amount != null,
    queryFn: ({ signal }) => {
      if (!scope || asOf == null) throw new Error("Missing platform snapshot");
      return readInterest24hAgo(async body => {
        const result = await portalFetch(ANALYTICS_BI_URL, { method: "POST", credentials: "omit", referrerPolicy: "no-referrer", signal: withTimeout(signal),
          headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        if (!result.ok) throw new Error("Open interest comparisons unavailable");
        return result.json();
      }, asOf, scope);
    },
    staleTime: 60_000, retry: 1,
  });
  if (amount == null) return null;
  if (query.isLoading) return <div role="status" aria-label="Loading 24-hour change"><Skeleton className="h-4 w-20" /></div>;
  return <DailyChange current={amount} prior={scope ? query.data : previous} />;
}
