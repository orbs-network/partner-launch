import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { SPOT_DEPLOYMENT_FEE_AMOUNT } from "@/config/funding";
import { SpotWorkspaceActionCard } from "./SpotWorkspaceActionCard";

export function SpotDepositSummary({ paid, children }: { paid: boolean; children: ReactNode }) {
  return <SpotWorkspaceActionCard title="1. Pay deployment fee">
    <p className="text-sm text-(--secondary-text)">A one-time fee to deploy your Spot workspace.</p>
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-(--control-bg) p-3 max-[370px]:gap-x-1 max-[370px]:px-2">
      <div className="flex items-center gap-2 max-[370px]:gap-1">
        <img src="/usdc.svg" alt="" width={36} height={36} className="max-[370px]:size-7" />
        <strong className="text-2xl font-semibold tabular-nums max-[370px]:text-xl">{SPOT_DEPLOYMENT_FEE_AMOUNT}</strong>
        <span className="text-base text-(--secondary-text) max-[370px]:text-sm">USDC</span>
      </div>
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-(--edge) bg-(--surface) py-1 pr-2 pl-1 text-[13px] leading-4 font-medium text-(--secondary-text) dark:bg-(--soft)">
        <img src="/chain-logos/42161.svg" alt="" width={18} height={18} className="rounded-full" />
        Arbitrum
      </span>
    </div>
    {paid ? <div role="status" className="flex min-h-[46px] items-center justify-center gap-2 rounded-[12px] bg-(--disabled-bg) text-sm font-semibold text-(--friendly-mint)">
      <Check size={16} aria-hidden="true" />Payment confirmed
    </div> : children}
  </SpotWorkspaceActionCard>;
}
