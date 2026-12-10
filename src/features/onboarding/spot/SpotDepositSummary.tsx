import { DepositedBadge } from "../components/DepositedBadge";
import type { ReactNode } from "react";
import { FUNDING_CHAIN_ID } from "@/config/funding";
import { DepositSummary } from "../components/DepositSummary";

export function SpotDepositSummary({ paid, children }: { paid: boolean; children: ReactNode }) {
  return <DepositSummary product="spot" chainId={FUNDING_CHAIN_ID}>
    {paid ? <DepositedBadge label="Payment confirmed" /> : children}
  </DepositSummary>;
}
