import type { ReactNode } from "react";
import { DepositNetworkRow } from "../components/DepositNetworkRow";
import { SPOT_DEPLOYMENT_FEE_AMOUNT } from "@/config/funding";

export function SpotDepositSummary({ children }: { children: ReactNode }) {
  return <>
    <section className="overflow-hidden rounded-[22px] border border-(--panel-border) bg-(--control-bg)" aria-labelledby="spot-deposit-title">
      <div className="p-5 max-[720px]:p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 id="spot-deposit-title" className="text-[13px] font-medium text-(--secondary-text)">Deployment fee</h2>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <img src="/usdc.svg" alt="" width={44} height={44} className="size-11 shrink-0" />
          <div className="flex min-w-0 items-baseline gap-2.5">
            <strong className="text-[48px] leading-none font-semibold tracking-[-1.8px] text-(--text) tabular-nums max-[370px]:text-[44px]">{SPOT_DEPLOYMENT_FEE_AMOUNT}</strong>
            <span className="text-lg font-medium text-(--muted)">USDC</span>
          </div>
          {children}
        </div>
      </div>
      <DepositNetworkRow name="Arbitrum" logo="/chain-logos/42161.svg" />
    </section>
  </>;
}
