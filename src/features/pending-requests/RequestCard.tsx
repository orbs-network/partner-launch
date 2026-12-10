import { PERPS_PLATFORM_FEE_HELP, SPOT_PLATFORM_FEE_HELP } from "../onboarding/platform-fee-help";
import { AFFILIATE_ID_HELP } from "../onboarding/affiliate-id-help";
import type { ReactNode } from "react";
import { formatSpotFeePercent } from "../onboarding/spot/spot-fee";
import { chainById } from "@/config/supported-chains";
import { FUNDING_CHAIN_ID } from "@/config/funding";
import { ArrowUpRight, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { FieldHelp } from "@/components/FieldHelp";
import { WalletExplorerLink } from "./WalletExplorerLink";
import { SpotNetworksDialog } from "../onboarding/spot/SpotNetworksDialog";
import { isReviewOnlyPerps, type PendingRequest } from "./request-record";

import type { WebsiteApproval } from "./useRegistryStatus";

const approvalLabels: Record<Exclude<WebsiteApproval, "pending">, string> = {
  checking: "Checking website approval…",
  approved: "Website approved",
  unavailable: "Website approval unavailable",
};
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

async function copyWorkspaceId(id: string, label: string) {
  try { await navigator.clipboard.writeText(id); toast.success(`${label} copied`); }
  catch { toast.error(`Copy failed. Select the ${label} to copy it.`); }
}

/** Read-only workspace details; status, guidance and actions live around it in SetupDetail. */
export function RequestCard({ request, websiteApproval, urlAction, children }: { request: PendingRequest; websiteApproval?: WebsiteApproval; urlAction?: ReactNode; children?: ReactNode }) {
  const reviewOnly = isReviewOnlyPerps(request);
  const label = reviewOnly ? "Requested revenue wallet" : "Revenue wallet";
  const websiteUrl = request.kind === "spot" ? request.dexUrl : request.integrationMode !== "api" ? request.appUrl : undefined;
  const paymentLabel = request.kind === "spot" ? "Fee transaction" : "Deposit transaction";
  const paymentHash = request.kind === "spot" ? request.feeTxHash : request.depositTxHash;
  const hashLabel = paymentHash && <span title={paymentHash} className="min-w-0 select-text" translate="no">{paymentHash.slice(0, 8)}...{paymentHash.slice(-8)}</span>;
  const paymentChain = chainById(request.kind === "spot" ? FUNDING_CHAIN_ID : request.depositChainId ?? null);
  const owners = request.ownerWallets ?? [];
  const workspaceId = reviewOnly ? request.partnerId : request.kind === "perps" ? request.affiliateId?.toUpperCase() : request.partnerId;
  const workspaceIdLabel = reviewOnly ? "Suggested Dex ID" : "Dex ID";
  const rows: { label: string; value: ReactNode; help?: string }[] = [
    ...(workspaceId ? [{ label: workspaceIdLabel, ...(request.kind === "perps" && !reviewOnly ? { help: AFFILIATE_ID_HELP } : {}), value: <span className="inline-flex min-w-0 max-w-full items-center gap-1"><span className="min-w-0 overflow-x-auto whitespace-nowrap select-text max-[370px]:text-[13px]">{workspaceId}</span><Button type="button" variant="ghost" size="icon" className="-my-2 size-11 shrink-0 bg-transparent text-(--link) hover:bg-transparent hover:text-(--link-hover)" aria-label={`Copy ${workspaceIdLabel}`} onClick={() => { void copyWorkspaceId(workspaceId, workspaceIdLabel); }}><Copy size={16} aria-hidden="true" /></Button></span> }] : []),
    ...(websiteUrl ? [{ label: "Website URL", value: <div className="min-w-0 max-w-full"><div className="flex min-w-0 items-center gap-1"><a href={websiteUrl} target="_blank" rel="noopener noreferrer" title={websiteUrl} className="block max-w-full min-w-0 truncate text-(--link) underline-offset-4 hover:text-(--link-hover) hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--focus-ring)">{websiteUrl.replace(/^https?:\/\//, "").replace(/\/$/, "")}<span className="sr-only"> (opens in a new tab)</span></a>{urlAction}</div>
      {websiteApproval && websiteApproval !== "pending" && <span role="status" className="mt-1 block text-xs text-(--muted)">{approvalLabels[websiteApproval]}</span>}
    </div> }] : []),
    ...(request.kind === "perps" ? [
      { label: reviewOnly ? "Submitted" : "Created", value: <time dateTime={request.savedAt}>{dateFormat.format(new Date(request.savedAt))}</time> },
    ] : []),
    ...(request.kind === "spot" ? [{ label: "Networks", value: <SpotNetworksDialog networks={request.spotNetworks} label="View networks" /> }] : []),
    { label: reviewOnly ? "Requested extra trading fee" : "Platform fee", help: reviewOnly ? undefined : request.kind === "perps" ? PERPS_PLATFORM_FEE_HELP : SPOT_PLATFORM_FEE_HELP, value: request.kind === "spot" ? request.tradingFeeTenthsBps === undefined ? "Not specified" : `${formatSpotFeePercent(request.tradingFeeTenthsBps)}%` : request.extraFeePercent === undefined ? "Not specified" : `${request.extraFeePercent}%` },
  ];
  return (
    <article aria-label={`${request.appName} ${request.kind === "spot" ? "Spot" : "Perps"} request`} className="overflow-hidden rounded-[22px] border border-(--edge) bg-(--surface)">
      <div className="px-6 pt-6 pb-0 max-[480px]:px-4">
        <dl className={cn("m-0 grid grid-cols-2 gap-x-6 gap-y-6 sm:gap-x-10", rows.length < 4 && (workspaceId ? "lg:grid-cols-[minmax(0,2fr)_repeat(2,minmax(0,1fr))]" : "lg:grid-cols-3"))}>
          {rows.map(row => <div key={row.label} className={cn("min-w-0", row.label === workspaceIdLabel && "max-md:col-span-2", row.label === "Website URL" && "max-sm:col-span-2")}><dt className="flex h-5 items-center gap-1 text-xs text-(--muted)">{row.label}{row.help ? <FieldHelp label={row.label}>{row.help}</FieldHelp> : null}</dt><dd className="m-0 mt-2 flex min-h-7 min-w-0 items-center select-text text-sm font-medium leading-relaxed [overflow-wrap:anywhere]" translate="no">{row.value}</dd></div>)}
        </dl>
        <dl className="m-0 mt-6 grid grid-cols-1 gap-x-10 gap-y-4 border-t border-(--edge) pt-5 sm:grid-cols-2">
          {owners.length ? <div className="min-w-0"><dt className="text-xs text-(--muted)">{owners.length === 1 ? "DEX owner wallet" : "DEX owner wallets"}</dt>{owners.map(address => <dd key={address} className="m-0 min-w-0"><WalletExplorerLink label="DEX owner wallet" address={address} chainIds={request.kind === "perps" ? request.chainIds : undefined} /></dd>)}</div> : null}
          <div className="min-w-0"><dt className="text-xs text-(--muted)">{label}</dt><dd className="m-0 min-w-0"><WalletExplorerLink label={label} address={request.kind === "spot" ? request.feesWallet : request.revenueWallet} chainIds={request.kind === "perps" ? request.chainIds : undefined} /></dd></div>
          {paymentHash && <div className="min-w-0 sm:col-span-2">
            <dt className="flex h-5 items-center gap-1 text-xs text-(--muted)">
              {paymentLabel}
              <FieldHelp label={paymentLabel}>{request.kind === "spot"
                ? "This USDC transfer paid the one-time deployment fee for your Spot setup."
                : "This transaction deposited USDC into your Perps trading account to use as collateral."}</FieldHelp>
            </dt>
            <dd className="m-0 text-sm [overflow-wrap:anywhere]">{paymentChain ? <a
              href={`${paymentChain.blockExplorers.default.url}/tx/${paymentHash}`} target="_blank" rel="noopener noreferrer"
              aria-label={`View transaction ${paymentHash} on ${paymentChain.name} explorer (opens in a new tab)`}
              className="inline-flex min-h-11 max-w-full items-center gap-1.5 text-(--link) underline-offset-4 hover:underline">
              {hashLabel}<ArrowUpRight size={14} className="shrink-0" aria-hidden="true" />
            </a> : hashLabel}</dd>
          </div>}
        </dl>
        {children ? <div className="-mx-6 mt-5 flex flex-wrap items-center gap-2 border-t border-(--edge) px-5 py-3 max-[480px]:-mx-4 max-[480px]:px-3" role="group" aria-label="More integration tools">{children}</div> : <div className="h-5" />}
      </div>
    </article>
  );
}
