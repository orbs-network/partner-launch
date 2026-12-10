import type { ReactNode } from "react";
import { SetupSummaryRow } from "./SetupSummaryRow";
import { cn } from "@/lib/utils";
import { chainById, chainLogo } from "../../../config/chains";
import { formatBuilderFeePercent } from "../builder-fee";
import { formatCreatorSharePercent } from "../creator-revenue";
import type { OnboardingDraft } from "../state/types";
import { RevenueWalletLink } from "./RevenueWalletLink";

export type SummaryField = "DEX name" | "network" | "platform fee" | "contact" | "DEX URL";

export type SetupSummaryData = Pick<OnboardingDraft, "displayName" | "partnerName" | "launchPath" | "chainIds" | "revenueWallet" | "requestedCreatorShareBps" | "builderFeeTenthsBps"> & { contact?: string; appUrl?: string; integrationMode?: OnboardingDraft["integrationMode"] };

const networkClass = "inline-flex h-8 min-h-0 max-w-full items-center gap-1.5 rounded-full border-0 bg-(--surface) py-1 pr-2.5 pl-1.5 text-xs leading-[1.4] font-normal text-(--secondary-text) max-[720px]:min-h-0 max-[720px]:py-1 max-[720px]:pr-2.5 max-[720px]:pl-1.5 max-[720px]:text-xs";

/** The same snapshot preview before confirmation and after saving. */
export function SetupSummary({ draft, dexId, dexIdLabel = "Dex ID", renderEdit, className, label, showNetwork = true, showUrl = true }: {
  draft: SetupSummaryData;
  dexId?: string;
  dexIdLabel?: string;
  renderEdit?: (field: SummaryField) => ReactNode;
  className?: string;
  label?: string;
  showNetwork?: boolean;
  showUrl?: boolean;
}) {
  const builderFee = formatBuilderFeePercent(draft.builderFeeTenthsBps);
  const feeValue = draft.builderFeeTenthsBps !== undefined
    ? builderFee ? `${builderFee}%` : "Not set"
    : draft.requestedCreatorShareBps == null ? "Not set" : `${formatCreatorSharePercent(draft.requestedCreatorShareBps)}%`;
  return (
    <section className={cn("rounded-[20px] border border-(--edge) bg-(--control-bg) px-5 max-[720px]:px-4", renderEdit && "[&_[data-summary-row]]:py-1.5", className)} aria-label={label ?? (renderEdit ? "Setup review" : "Saved setup details")}>
      {draft.displayName && <SetupSummaryRow label="DEX name" edit={renderEdit?.("DEX name")}>
        <strong className="text-lg leading-snug font-semibold text-(--text)">{draft.displayName}</strong>
      </SetupSummaryRow>}
      {dexId && <SetupSummaryRow label={dexIdLabel}><span translate="no">{dexId}</span></SetupSummaryRow>}
      {showNetwork && <SetupSummaryRow label="Network" edit={renderEdit?.("network")}>
        <ul className="m-0 flex min-w-0 list-none flex-wrap gap-1.5 p-0" aria-label="Selected networks">
          {draft.chainIds.map(id => <li key={id} className="min-w-0 max-w-full"><span className={networkClass}>
            <img className="size-[18px] shrink-0 rounded-full object-contain" src={chainLogo(id)} width={18} height={18} alt="" />
            <span>{chainById(id)?.name}</span>
          </span></li>)}
        </ul>
      </SetupSummaryRow>}
      <SetupSummaryRow label={draft.builderFeeTenthsBps === undefined ? "Requested fee share" : "Platform fee"} edit={renderEdit?.("platform fee")}>
        <strong className="text-lg leading-tight font-semibold text-(--link) tabular-nums">{feeValue}</strong>
      </SetupSummaryRow>
      <SetupSummaryRow label="Revenue wallet">
        <span className="font-mono text-xs"><RevenueWalletLink address={draft.revenueWallet} chainIds={draft.chainIds} /></span>
      </SetupSummaryRow>
      {showUrl && draft.integrationMode !== "api" && (draft.appUrl || renderEdit) && <SetupSummaryRow label="DEX URL" edit={renderEdit?.("DEX URL")}>
        {draft.appUrl || "Not provided"}
      </SetupSummaryRow>}
      {(draft.contact || renderEdit) && <SetupSummaryRow label="Contact" edit={renderEdit?.("contact")}>
        {draft.contact || "Not provided"}
      </SetupSummaryRow>}
    </section>
  );
}
