import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { SetupSummaryRow } from "../components/SetupSummaryRow";
import { RevenueWalletLink } from "../components/RevenueWalletLink";
import { formatSpotFeePercent } from "./spot-fee";
import { SpotNetworksDialog } from "./SpotNetworksDialog";
import type { SpotEditableField, SpotSetupSnapshot } from "./spot-setup";

type Props = Pick<SpotSetupSnapshot, "appName" | "partnerId" | "contact" | "dexUrl" | "integrationMode" | "feesWallet" | "tradingFeeTenthsBps"> & {
  renderEdit?: (field: SpotEditableField) => ReactNode;
};

export function SpotSummary({ appName, partnerId, contact, dexUrl, integrationMode, feesWallet, tradingFeeTenthsBps, renderEdit }: Props) {
  return <section className={cn("rounded-[20px] border border-(--edge) bg-(--control-bg) px-5 max-[720px]:px-4", renderEdit && "[&_[data-summary-row]]:py-1.5")} aria-label={renderEdit ? "Setup review" : "Saved workspace details"}>
    <SetupSummaryRow label="DEX name" edit={renderEdit?.("appName")}>
      <strong className="text-lg leading-snug font-semibold text-(--text)">{appName}</strong>
    </SetupSummaryRow>
    {renderEdit && integrationMode === "existing" && partnerId && <SetupSummaryRow label="Partner ID">{partnerId}</SetupSummaryRow>}
    {renderEdit && <SetupSummaryRow label="Networks" edit={<SpotNetworksDialog label="View networks" compact />}>All supported networks</SetupSummaryRow>}
    <SetupSummaryRow label="Platform fee" edit={renderEdit?.("tradingFeePercent")}>
      <strong className="text-lg leading-tight font-semibold text-(--link) tabular-nums">{formatSpotFeePercent(tradingFeeTenthsBps)}%</strong>
    </SetupSummaryRow>
    <SetupSummaryRow label="Revenue wallet">
      <span className="font-mono text-xs"><RevenueWalletLink address={feesWallet} chainIds={[1]} /></span>
    </SetupSummaryRow>
    {dexUrl && <SetupSummaryRow label="DEX URL">{dexUrl}</SetupSummaryRow>}
    {(contact || renderEdit) && <SetupSummaryRow label="Contact" edit={renderEdit?.("contact")}>{contact || "Not provided"}</SetupSummaryRow>}
  </section>;
}
