import type { ReactNode } from "react";
import { DepositNetworkRow } from "./DepositNetworkRow";
import { PERPS_DEPOSIT_AMOUNT } from "../perps-deposit-amount";
import { chainById, chainLogo } from "@/config/chains";

export function DepositSummary({ chainId, children }: { chainId: number | null; children: ReactNode }) {
  const chain = chainById(chainId);
  return (
    <>
      <section className="overflow-hidden rounded-[22px] border border-(--panel-border) bg-(--control-bg)" aria-labelledby="required-deposit-title">
        <div className="p-5 max-[720px]:p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 id="required-deposit-title" className="text-[13px] font-medium text-(--secondary-text)">Deposit amount</h2>
          </div>
          <p className="mt-1 text-sm leading-relaxed text-(--muted)">The deposit funds your Perps trading account and serves as collateral for your trades.</p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <img src="/usdc.svg" alt="" width={44} height={44} className="size-11 shrink-0" />
            <div className="flex min-w-0 items-baseline gap-2.5">
              <strong className="text-[48px] leading-none font-semibold tracking-[-1.8px] text-(--text) tabular-nums max-[370px]:text-[44px]">{PERPS_DEPOSIT_AMOUNT}</strong>{" "}
              <span className="text-lg font-medium text-(--muted)">USDC</span>
            </div>
            {children}
          </div>
        </div>
        <DepositNetworkRow name={chain?.name ?? "Your chosen network"} logo={chain ? chainLogo(chain.id) : undefined} />
      </section>
    </>
  );
}
