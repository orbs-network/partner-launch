import { DepositedBadge } from "../components/DepositedBadge";
import type { ReactNode } from "react";
import { FUNDING_CHAIN_ID } from "@/config/funding";
import { DepositSummary } from "../components/DepositSummary";

export function SpotDepositSummary({ paid, credited, children, amountUsdc }: { amountUsdc: string; paid: boolean; credited?: boolean; children: ReactNode }) {
  return <DepositSummary product="spot" amountUsdc={amountUsdc} chainId={FUNDING_CHAIN_ID}>
    {paid ? <DepositedBadge label={credited ? "Deployment fee covered by credit" : "Payment confirmed"} /> : children}
  </DepositSummary>;
}
