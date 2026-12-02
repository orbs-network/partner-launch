import { PERPS_PLATFORM_FEE_HELP, SPOT_PLATFORM_FEE_HELP } from "../onboarding/platform-fee-help";
import { AFFILIATE_ID_HELP } from "../onboarding/affiliate-id-help";
import type { ReactNode } from "react";
import { formatSpotFeePercent } from "../onboarding/spot/spot-fee";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FieldHelp } from "@/components/FieldHelp";
import { chainById, chainLogo } from "@/config/chains";
import { WalletExplorerLink } from "./WalletExplorerLink";
import { SpotNetworksDialog } from "../onboarding/spot/SpotNetworksDialog";
import type { PendingRequest } from "./request-record";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
async function copyWorkspaceId(id: string, label: string) {
  try { await navigator.clipboard.writeText(id); toast.success(`${label} copied`); }
  catch { toast.error(`Copy failed. Select the ${label} to copy it.`); }
}

/** Read-only workspace details; status, guidance and actions live around it in SetupDetail. */
export function RequestCard({ request, action, urlAction, children }: { request: PendingRequest; action?: ReactNode; urlAction?: ReactNode; children?: ReactNode }) {
  const label = "Revenue wallet";
  const websiteUrl = request.kind === "spot" ? request.dexUrl : request.appUrl;
  const owners = request.ownerWallets ?? [];
  const workspaceId = request.kind === "perps" ? request.affiliateId : request.partnerId;
  const workspaceIdLabel = request.kind === "perps" ? "Affiliate ID" : "Partner ID";
  const rows: { label: string; value: ReactNode; help?: string }[] = [
    ...(workspaceId ? [{ label: workspaceIdLabel, ...(request.kind === "perps" ? { help: AFFILIATE_ID_HELP } : {}), value: <span className="inline-flex min-w-0 items-center gap-1"><span className="select-text [overflow-wrap:anywhere]">{workspaceId}</span><Button type="button" variant="ghost" size="icon" className="-my-2 size-11 shrink-0 bg-transparent text-(--link) hover:bg-transparent hover:text-(--link-hover)" aria-label={`Copy ${workspaceIdLabel}`} onClick={() => { void copyWorkspaceId(workspaceId, workspaceIdLabel); }}><Copy size={16} aria-hidden="true" /></Button></span> }] : []),
    { label: "Website URL", value: websiteUrl ? <a href={websiteUrl} target="_blank" rel="noopener noreferrer" title={websiteUrl} className="block min-w-0 truncate text-(--link) underline-offset-4 hover:text-(--link-hover) hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--focus-ring)">{websiteUrl.replace(/^https?:\/\//, "").replace(/\/$/, "")}<span className="sr-only"> (opens in a new tab)</span></a> : urlAction ?? "Not added yet" },
    ...(request.kind === "perps" ? [{ label: "Network", value: <span className="flex flex-wrap items-center gap-x-3 gap-y-2">{request.chainIds.map(id => { const chain = chainById(id); return <span key={id} className="inline-flex items-center gap-2">{chain ? <img src={chainLogo(id)} width={22} height={22} alt="" className="size-[22px] shrink-0 rounded-full object-contain" /> : null}<span>{chain?.name ?? `Chain ${id}`}</span></span>; })}</span> }] : [{ label: "Networks", value: request.spotNetworks ? <SpotNetworksDialog networks={request.spotNetworks} label={`${request.spotNetworks.length} networks`} /> : <SpotNetworksDialog label="All supported networks" /> }]),
    { label: "Platform fee", help: request.kind === "perps" ? PERPS_PLATFORM_FEE_HELP : SPOT_PLATFORM_FEE_HELP, value: request.kind === "spot" ? request.tradingFeeTenthsBps === undefined ? "Not specified" : `${formatSpotFeePercent(request.tradingFeeTenthsBps)}%` : request.extraFeePercent === undefined ? "Not specified" : `${request.extraFeePercent}%` },
    ...(request.kind === "perps" && request.depositTxHash && request.depositChainId && chainById(request.depositChainId) ? [{ label: "Deposit transaction", value: <a href={`${chainById(request.depositChainId)!.blockExplorers.default.url.replace(/\/$/, "")}/tx/${request.depositTxHash}`} target="_blank" rel="noopener noreferrer" className="text-(--link) underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--focus-ring)" title={request.depositTxHash}>{request.depositTxHash.slice(0, 10)}...{request.depositTxHash.slice(-8)}<span className="sr-only"> (opens in a new tab)</span></a> }] : []),
    { label: "Created at", value: <time dateTime={request.savedAt}>{dateFormat.format(new Date(request.savedAt))}</time> },
  ];
  return (
    <article aria-label={`${request.appName} ${request.kind === "spot" ? "Spot" : "Perps"} request`} className="overflow-hidden rounded-[22px] border border-(--edge) bg-(--surface)">
      <div className="px-6 pt-5 pb-0 max-[480px]:px-4">
        <dl className="m-0 grid grid-cols-2 gap-x-5 gap-y-5 max-[360px]:grid-cols-1 sm:grid-cols-3 sm:gap-x-8">
          {rows.map(row => <div key={row.label} className="min-w-0"><dt className="flex h-5 items-center gap-1 text-xs text-(--muted)">{row.label}{row.help ? <FieldHelp label={row.label}>{row.help}</FieldHelp> : null}</dt><dd className="m-0 mt-1.5 flex min-h-7 min-w-0 items-center select-text text-sm font-medium leading-relaxed [overflow-wrap:anywhere]" translate="no">{row.value}</dd></div>)}
        </dl>
        <dl className="m-0 mt-5 grid grid-cols-1 gap-x-8 gap-y-3 border-t border-(--edge) pt-4 sm:grid-cols-2">
          {owners.length ? <div className="min-w-0"><dt className="text-xs text-(--muted)">{owners.length === 1 ? "DEX owner wallet" : "DEX owner wallets"}</dt>{owners.map(address => <dd key={address} className="m-0 min-w-0"><WalletExplorerLink label="DEX owner wallet" address={address} chainIds={request.kind === "perps" ? request.chainIds : undefined} /></dd>)}</div> : null}
          <div className="min-w-0"><dt className="text-xs text-(--muted)">{label}</dt><dd className="m-0 min-w-0"><WalletExplorerLink label={label} address={request.kind === "spot" ? request.feesWallet : request.revenueWallet} chainIds={request.kind === "perps" ? request.chainIds : undefined} /></dd></div>
        </dl>
        {children ? <div className="-mx-6 flex flex-wrap items-center justify-between gap-2 border-t border-(--edge) px-6 py-4 max-[480px]:-mx-4 max-[480px]:px-4" role="group" aria-label="Workspace actions">
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">{children}</div>
          {action}
        </div> : null}
      </div>
    </article>
  );
}
