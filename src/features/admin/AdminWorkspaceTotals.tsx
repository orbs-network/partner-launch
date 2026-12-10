import { portalFetch } from "../../lib/telemetry/portal-fetch.js";
import { useQuery } from "@tanstack/react-query";
import { AdminTableCell } from "./AdminTable";
import { Skeleton } from "@/components/ui/skeleton";
import type { AdminWorkspace } from "./admin-workspace";

const usdFees = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const usdVolume = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const usdc = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

export function AdminWorkspaceTotals({ workspace, email }: { workspace: AdminWorkspace; email: string }) {
  const totals = useQuery({
    queryKey: ["admin-workspaces", email, "totals", workspace.id], staleTime: 60_000, gcTime: 0, retry: false,
    queryFn: async ({ signal }): Promise<{ fees: number | null; volume: number | null }> => {
      const response = await portalFetch("/api/admin-requests", { method: "POST", signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "totals", id: workspace.id }) });
      if (!response.ok) throw new Error("Workspace totals are unavailable.");
      return response.json();
    },
  });
  return <>{(["fees", "volume"] as const).map(key => {
    const label = key === "fees" ? "Platform fees" : "Total volume";
    const value = totals.data?.[key];
    return <AdminTableCell label={label} key={key} className="tabular-nums">
      {totals.isPending ? <Skeleton className="inline-block h-3 w-14" aria-label={`Loading ${label.toLowerCase()}`} /> :
        value == null || value === 0 ? "0" :
        key === "volume" ? usdVolume.format(value) :
        workspace.product === "perps" ? usdc.format(value) + " USDC" : usdFees.format(value)}
    </AdminTableCell>;
  })}</>;
}
