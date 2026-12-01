import { Skeleton } from "./ui/skeleton";

const spotActivity = ["Orders", "Completed orders", "Placed order value"];
const spotStatuses = ["Open", "Completed", "Partially completed", "Cancelled", "Expired", "Failed"];
const perpsActivity = ["All-time volume", "Executed volume", "Trades", "Estimated traders", "Average trade size", "Deposits", "Withdrawals", "Liquidated positions"];
const perpsPlatform = ["Open interest", "Accounts", "Accounts with positions", "Open positions", "Total equity", "Available balance", "Margin used"];

function Cards({ labels, columns = 4 }: { labels: string[]; columns?: 3 | 4 }) {
  return <div className={`grid grid-cols-2 gap-3 ${columns === 3 ? "sm:grid-cols-3" : "sm:grid-cols-4"}`}>{labels.map(label => <div key={label} className="min-w-0 rounded-[20px] border border-(--edge) bg-(--surface) p-4 sm:p-5"><p className="text-[13px] font-medium text-(--muted)">{label}</p><Skeleton className="mt-3 h-6 w-20 max-w-full" /></div>)}</div>;
}

export function AnalyticsSkeleton({ product }: { product: "spot" | "perps" }) {
  return <div role="status" aria-label={`Loading ${product === "spot" ? "Spot" : "Perps"} analytics`} aria-busy="true" className="grid gap-4">
    <section className="grid gap-2"><h2 className="text-base font-semibold tracking-[-0.2px]">{product === "spot" ? "Order activity" : "Trading activity"}</h2><Cards labels={product === "spot" ? spotActivity : perpsActivity} /></section>
    {product === "spot" ? <section className="grid gap-2"><h2 className="text-base font-semibold tracking-[-0.2px]">Order status</h2><Cards labels={spotStatuses} /></section> : null}
    <section className="rounded-[22px] border border-(--edge) bg-(--surface) p-5 sm:p-6"><h2 className="text-base font-semibold tracking-[-0.2px]">{product === "spot" ? "Order activity" : "Top markets"}</h2><Skeleton className={product === "spot" ? "mt-5 h-52 w-full" : "mt-5 h-24 w-full"} /></section>
    {product === "perps" ? <section className="grid gap-2"><h2 className="text-base font-semibold tracking-[-0.2px]">Platform snapshot</h2><Cards labels={perpsPlatform} columns={3} /></section> : null}
  </div>;
}
