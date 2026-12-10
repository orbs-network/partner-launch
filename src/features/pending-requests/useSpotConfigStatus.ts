import { portalFetch } from "../../lib/telemetry/portal-fetch.js";
import { withTimeout } from "../../lib/abort-signal.js";
import { useQuery } from "@tanstack/react-query";
import { validateDexName } from "../onboarding/dex-identity";
import { generateSpotAppId } from "../onboarding/spot/app-id";
import type { WorkspaceStatus } from "./WorkspaceStatusBadge";
import type { SpotRequest } from "./request-record";

export function useSpotConfigStatus(request: Pick<SpotRequest, "appName" | "partnerId" | "notification" | "notificationSkipped" | "status"> | undefined, visible = true) {
  const eligible = !!request && (request.notification === "telegram" || request.notificationSkipped === true) && !validateDexName(request.appName);
  const query = useQuery<string[]>({
    queryKey: ["spot-config-status"],
    enabled: q => eligible && (visible || q.state.status === "pending"),
    queryFn: async ({ signal }) => {
      const response = await portalFetch("/api/spot-status", { signal: withTimeout(signal), cache: "no-store" });
      if (!response.ok) throw new Error("Spot configuration unavailable");
      const data: unknown = await response.json();
      if (!data || typeof data !== "object" || !("keys" in data) || !Array.isArray(data.keys) ||
        !data.keys.every(key => typeof key === "string" && key.length <= 160)) throw new Error("Invalid Spot configuration");
      return data.keys as string[];
    },
    refetchInterval: 60_000,
    retry: 1,
    staleTime: 20_000,
  });
  const approved = request?.status === "approved";
  const ready = eligible && approved && !!query.data?.includes(request.partnerId ?? generateSpotAppId(request.appName));
  const workspaceStatus: WorkspaceStatus = eligible && query.isError ? "error"
    : eligible && !query.data ? "checking" : ready ? "ready" : approved ? "approved" : "pending";
  return { ...query, eligible, ready, workspaceStatus };
}
