import { DepositNetworkRow } from "./DepositNetworkRow";
import { FUNDING_AMOUNT } from "@/config/funding";
import { Skeleton } from "@/components/ui/skeleton";
import type { Collateral } from "../collateral";
import { chainById, chainLogo } from "@/config/chains";

export function DepositSummary({ chainId, collateral, loading, error, onRetry }: { chainId: number | null; collateral?: Collateral; loading: boolean; error: boolean; onRetry: () => void }) {
  const chain = chainById(chainId);
  return (
    <>
      <section className="overflow-hidden rounded-[22px] border border-(--panel-border) bg-(--control-bg)" aria-labelledby="required-deposit-title">
        <div className="p-5 max-[720px]:p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 id="required-deposit-title" className="text-[13px] font-medium text-(--secondary-text)">Deposit amount</h2>
          </div>
          <div className="mt-4 flex items-center gap-3">
            {collateral?.symbol === "USDC" ? <img src="/usdc.svg" alt="" width={44} height={44} className="size-11 shrink-0" /> : collateral ? <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-emerald-600 text-lg font-bold text-white">₮</span> : loading ? <Skeleton className="size-11 shrink-0 rounded-full" /> : <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-(--soft) text-lg text-(--muted)">?</span>}
            <div className="flex min-w-0 items-baseline gap-2.5">
              <strong className="text-[48px] leading-none font-semibold tracking-[-1.8px] text-(--text) tabular-nums max-[370px]:text-[44px]">{FUNDING_AMOUNT}</strong>{" "}
              {collateral ? <span className="text-lg font-medium text-(--muted)">{collateral.symbol}</span> : loading ? <div aria-label="Checking collateral"><Skeleton className="h-6 w-16" /></div> : <span className="text-sm text-(--muted)">Unavailable</span>}
            </div>
          </div>
        </div>
        <DepositNetworkRow name={chain?.name ?? "Your chosen network"} logo={chain ? chainLogo(chain.id) : undefined} />
      </section>
      {error ? <p role="alert" className="mt-3 text-[13px] text-(--danger)">We couldn’t load the deposit token for this network. <button type="button" onClick={onRetry} className="min-h-11 underline">Try again</button></p> : null}
      <p className="mt-3 text-[13px] leading-[1.7] text-(--muted)">This is not a setup fee. The 100 USDC will be deposited into your trading account and available as trading balance after activation.</p>
    </>
  );
}
