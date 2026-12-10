import type { ReactNode } from "react";
import { chainById, chainLogo } from "@/config/chains";
import { FUNDING_CHAIN_ID, SPOT_DEPLOYMENT_FEE_AMOUNT } from "@/config/funding";
import { PERPS_DEPOSIT_AMOUNT } from "../perps-deposit-amount";
import { DepositNetworkRow } from "./DepositNetworkRow";
import { WorkspaceActionCard } from "./WorkspaceActionCard";

export function DepositSummary({ chainId, children, product = "perps", amountUsdc }: {
  chainId: number | null; children: ReactNode; product?: "spot" | "perps"; amountUsdc?: string;
}) {
  const spot = product === "spot";
  const chain = chainById(chainId);
  return <WorkspaceActionCard title={spot ? "1. Submit deployment fee" : "1. Fund your trading account"}>
    <p className="text-sm leading-relaxed text-(--secondary-text)">
      {spot ? "A one-time deployment fee for your Spot setup." : "Deposit USDC into your Perps trading account to use as collateral."}
    </p>
    <div className="flex items-end justify-between gap-3 py-2">
      <div className="flex shrink-0 items-end gap-2 max-[370px]:gap-1">
        <img src="/usdc.svg" alt="" width={44} height={44} className="size-11 max-[370px]:size-8" />
        <span className="inline-flex items-baseline gap-2 max-[370px]:gap-1">
          <strong className="text-2xl font-semibold tabular-nums">{amountUsdc ?? (spot ? SPOT_DEPLOYMENT_FEE_AMOUNT : PERPS_DEPOSIT_AMOUNT)}</strong>
          <span className="text-base text-(--secondary-text)">USDC</span>
        </span>
      </div>
      <DepositNetworkRow label={spot ? "Payment network" : "Deposit network"}
        name={chainId === FUNDING_CHAIN_ID ? "Arbitrum One" : chain?.name ?? "Your chosen network"} logo={chainId ? chainLogo(chainId) : undefined} />
    </div>
    {children}
  </WorkspaceActionCard>;
}
