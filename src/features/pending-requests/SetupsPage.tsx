import { BarChart3, Inbox, LayoutDashboard, Plus, Wallet } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useAccount } from "wagmi";
import { Button } from "@/components/ui/button";
import { ContentSkeleton } from "@/components/ContentSkeleton";
import { chainById, chainLogo } from "@/config/chains";
import { useSearchLocation } from "@/hooks/useSearchLocation";
import { cn } from "@/lib/utils";
import { SetupDetail } from "./SetupDetail";
import { SetupAnalytics } from "./SetupAnalytics";
import { useSetupStatus } from "./useSetupStatus";
import { useSetupCounts } from "./useSetupCounts";
import { useWalletRequests } from "./wallet-requests-context";
import { findWorkspace, workspacePartnerId } from "./workspace-location";
import { WorkspacePreviewRow } from "./WorkspacePreviewRow";
import { WorkspaceCardSkeleton } from "./WorkspaceCardSkeleton";
import { WorkspaceStatusBadge } from "./WorkspaceStatusBadge";
import { useSpotConfigStatus } from "./useSpotConfigStatus";

/**
 * My workspaces dashboard (`/setups?id=…&section=overview|analytics`).
 */
export function SetupsPage({ onCancellationBusyChange, onCreateSetup }: {
  onCancellationBusyChange?: (busy: boolean) => void;
  onCreateSetup: () => void;
}) {
  const { requests, error, statusOf } = useSetupCounts();
  const { loading: requestsLoading, address } = useWalletRequests();
  // A returning wallet is still reconnecting: show loading instead of empty lists or the connect prompt.
  const { status: walletStatus } = useAccount();
  const reconnecting = walletStatus === "connecting" || walletStatus === "reconnecting";
  const loading = requestsLoading || reconnecting;
  const { openConnectModal } = useConnectModal();
  const params = new URLSearchParams(useSearchLocation());
  const requestedId = params.get("id");
  const [cancelling, setCancelling] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const requested = findWorkspace(requests, requestedId, params.get("product"));
  const selected = requestedId ? requested ?? requests[0] : undefined;
  const selectedReviewStatus = selected ? statusOf(selected) : "pending";
  const selectedStatus = useSetupStatus(selected, selectedReviewStatus);
  const spotStatus = useSpotConfigStatus(selected?.kind === "spot" ? selected : undefined);
  const configPending = selected?.kind === "spot" ? spotStatus.eligible && !spotStatus.data && !spotStatus.isError : selectedStatus.configurationPending;
  const configError = selected?.kind === "spot" ? spotStatus.eligible && spotStatus.isError : selectedStatus.configurationError;
  const badgeStatus = !selected || configPending ? null : configError ? "error" : (selected.kind === "spot" ? spotStatus.ready : selectedStatus.live) ? "ready" : selectedStatus.registryStatus;
  const section = params.get("section") === "analytics" ? "analytics" : "overview";
  const onCancelBusyChange = useCallback((busy: boolean) => { setCancelling(busy); onCancellationBusyChange?.(busy); }, [onCancellationBusyChange, setCancelling]);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    headingRef.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!requested || requestedId !== requested.id) return;
    const next = new URLSearchParams(window.location.search);
    next.set("id", workspacePartnerId(requested));
    next.set("product", requested.kind);
    window.history.replaceState(window.history.state, "", `?${next.toString()}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, [requested, requestedId]);
  function update(changes: Record<string, string | null>) {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(changes)) if (value) next.set(key, value); else next.delete(key);
    window.history.replaceState(window.history.state, "", `?${next.toString()}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }
  function select(id: string | null) {
    const request = requests.find(item => item.id === id);
    const next = new URLSearchParams(window.location.search);
    if (request) { next.set("id", workspacePartnerId(request)); next.set("product", request.kind); }
    else { next.delete("id"); next.delete("product"); }
    window.history.replaceState(window.history.state, "", `?${next.toString()}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }
  const navigation = selected || (requestedId && loading) ? <div className="inline-flex max-w-full shrink-0 gap-2 border-b border-(--edge)" role="group" aria-label={selected ? `${selected.appName} sections` : "Workspace sections"}>
    {([["overview", "Overview", LayoutDashboard], ["analytics", "Analytics", BarChart3]] as const).map(([id, label, Icon]) => (
      <Button key={id} id={`workspace-section-${id}`} type="button" variant="ghost" size="sm" aria-pressed={section === id} disabled={cancelling} onClick={() => { update({ section: id === "overview" ? null : id }); requestAnimationFrame(() => document.getElementById(`workspace-section-${id}`)?.focus({ preventScroll: true })); }}
        className={cn("-mb-px min-h-11 gap-2 rounded-none border-0 border-b-2 px-3 text-sm hover:bg-transparent", section === id ? "border-b-(--link) text-(--link)" : "border-b-transparent text-(--muted)")}>
        <Icon size={16} aria-hidden="true" />{label}
      </Button>
    ))}
  </div> : null;
  const heading = <h1 ref={headingRef} tabIndex={-1} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-lg font-semibold tracking-[-0.3px] wrap-anywhere focus:outline-none max-[767px]:text-base">
    {address && !loading && !error && selected ? <><span>{selected.appName}</span><span aria-hidden="true" className="text-(--muted)">·</span>{selected.kind === "perps" ? <><span>Perps</span><span aria-hidden="true" className="text-(--muted)">·</span>{selected.chainIds.map(id => {
      const chain = chainById(id);
      return <span key={id} className="inline-flex items-center gap-1.5">{chain ? <img src={chainLogo(id)} width={20} height={20} alt="" className="size-5 shrink-0 rounded-full object-contain" /> : null}{chain?.name ?? `Network ${id}`}</span>;
    })}</> : <span>Spot</span>}{badgeStatus ? <WorkspaceStatusBadge status={badgeStatus} /> : null}</> : "My workspaces"}
  </h1>;
  const workspaceLoading = <div className="mt-5"><div className="mb-5">{navigation}</div><WorkspaceCardSkeleton label={reconnecting ? "Connecting your wallet" : "Loading workspace"} /></div>;
  return (
    <main id="main" className="mx-auto mt-8 mb-10 w-[min(900px,calc(100%-40px))] flex-1 max-[767px]:mt-4 max-[720px]:w-[calc(100%-24px)]">
      {!requestedId || (selected && !loading && !error) ? heading : <h1 ref={headingRef} tabIndex={-1} className="sr-only">Workspace</h1>}
      {reconnecting ? requestedId ? workspaceLoading : <div className="mt-6"><ContentSkeleton label="Connecting your wallet" /></div> : !address ? (
        <div className="mt-8 rounded-[24px] border border-(--edge) bg-(--surface) px-6 py-12 text-center">
          <Wallet size={28} className="mx-auto text-(--muted)" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-semibold text-(--text)">Connect the wallet you set up with</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm text-(--muted)">Your workspaces are linked to the wallet that submitted each setup.</p>
          <Button type="button" className="mt-5" disabled={!openConnectModal} onClick={openConnectModal}>Connect wallet</Button>
          <p className="mt-4 text-sm text-(--muted)">No setup yet? <button type="button" onClick={onCreateSetup} className="min-h-11 border-0 bg-transparent p-0 font-medium text-(--link) hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--focus-ring)">Start one</button></p>
        </div>
      ) : <>
        {error ? <p role="alert" className="mt-5 rounded-xl border border-(--warning-border) bg-(--warning-bg) p-3 text-sm text-(--warning-text)">{error}</p> : null}
        {!error ? <>
        {loading ? requestedId ? workspaceLoading : <div className="mt-5"><ContentSkeleton label="Loading your workspaces" /></div>
          : !requestedId && requests.length > 0 ? (
            <ul className="mt-5 grid list-none gap-3 p-0 [&>li]:rounded-2xl [&>li]:border [&>li]:border-(--edge) [&>li]:bg-(--surface) [&>li>a]:rounded-2xl [&>li>a]:px-4 [&>li>a]:py-4" aria-label="Your workspaces">
              {requests.map(request => <WorkspacePreviewRow key={request.id} request={request} disabled={cancelling} menu={false} visible onSelect={() => {}} />)}
            </ul>
          ) : !selected ? (
            <div className="mt-8 rounded-[24px] border border-(--edge) bg-(--surface) px-6 py-14 text-center">
              <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-(--primary-soft) text-(--link)"><Inbox size={23} aria-hidden="true" /></span>
              <h2 className="mt-4 text-lg font-semibold text-(--text)">No workspaces yet</h2>
              <p className="mt-2 text-sm text-(--muted)">Create a setup to get started with Spot or Perps.</p>
              <Button type="button" size="sm" disabled={cancelling} onClick={onCreateSetup} className="mt-5 min-h-11 rounded-xl px-4 text-sm"><Plus size={16} aria-hidden="true" />Create workspace</Button>
            </div>
          ) : (
            <div className="mt-5">
              {section !== "analytics" ? <div className="mb-5">{navigation}</div> : null}
              <section aria-label={`${selected.appName} details`} className="min-w-0">
                {section === "analytics"
                  ? <SetupAnalytics key={selected.id} request={selected} navigation={navigation} />
                  : <SetupDetail key={selected.id} request={selected} status={selectedReviewStatus} live={selectedStatus} cancelling={cancelling} onCancelBusyChange={onCancelBusyChange} onCancelled={() => { select(requests.find(item => item.id !== selected.id)?.id ?? null); headingRef.current?.focus(); }} />}
              </section>
            </div>
          )}
        </> : null}
      </>}
    </main>
  );
}
