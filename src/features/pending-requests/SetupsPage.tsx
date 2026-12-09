import { BarChart3, Inbox, LayoutDashboard, Plus, Wallet } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useAccount } from "wagmi";
import { Button } from "@/components/ui/button";
import { ContentSkeleton } from "@/components/ContentSkeleton";
import { navigateWithinApp, useSearchLocation } from "@/hooks/useSearchLocation";
import { cn } from "@/lib/utils";
import { SetupDetail } from "./SetupDetail";
import { SetupAnalytics } from "./SetupAnalytics";
import { useRegistryStatus } from "./useRegistryStatus";
import { useWalletRequests } from "./wallet-requests-context";
import { findWorkspace, workspacePartnerId } from "./workspace-location";
import { WorkspacePreviewRow } from "./WorkspacePreviewRow";
import { WorkspaceCardSkeleton } from "./WorkspaceCardSkeleton";
import { SetupHeader } from "./SetupHeader";
import { useSpotConfigStatus } from "./useSpotConfigStatus";
import { isReviewOnlyPerps } from "./request-record";
import { RequestCard } from "./RequestCard";

/**
 * My workspaces dashboard (`/workspaces?id=…&section=overview|analytics`).
 */
export function SetupsPage({ onCancellationBusyChange, onCreateSetup }: {
  onCancellationBusyChange?: (busy: boolean) => void;
  onCreateSetup: () => void;
}) {
  const { requests, error, loading: requestsLoading, address, refresh, refreshError, canCreateWorkspace } = useWalletRequests();
  // A returning wallet is still reconnecting: show loading instead of empty lists or the connect prompt.
  const { status: walletStatus } = useAccount();
  const reconnecting = walletStatus === "connecting" || walletStatus === "reconnecting";
  const loading = requestsLoading || reconnecting;
  const { openConnectModal } = useConnectModal();
  const params = new URLSearchParams(useSearchLocation());
  const requestedId = params.get("id");
  const [cancelling, setCancelling] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const selected = findWorkspace(requests, requestedId, params.get("product"));
  const reviewOnly = isReviewOnlyPerps(selected);
  const recoverToList = !!requestedId && !!address && !loading && !error && !refreshError && !selected && requests.length > 0;
  const perps = useRegistryStatus(selected?.kind === "perps" && !reviewOnly ? selected : undefined);
  const spot = useSpotConfigStatus(selected?.kind === "spot" ? selected : undefined);
  const config = selected?.kind === "spot" ? spot : perps;
  const configPending = config.eligible && !config.data && !config.isError;
  const websiteApproval = selected?.kind === "perps" ? perps.websiteApproval : undefined;
  const activationStatus = reviewOnly ? "review-pending" : config.workspaceStatus;
  const section = !reviewOnly && params.get("section") === "analytics" ? "analytics" : "overview";
  // Registration can land while the page is open: check again on entering Analytics instead of waiting for the next poll.
  const { refetch: refetchRegistration, eligible: registrationEligible } = perps;
  const analyticsVisit = section === "analytics" && registrationEligible ? selected?.id : undefined;
  const [recheckedVisit, setRecheckedVisit] = useState<string>();
  const recheckingRegistration = perps.data === "pending" && !!analyticsVisit && recheckedVisit !== analyticsVisit;
  useEffect(() => {
    if (analyticsVisit) void refetchRegistration({ cancelRefetch: false }).finally(() => setRecheckedVisit(analyticsVisit));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per Analytics visit, not on every pending poll
  }, [analyticsVisit]);
  const onCancelBusyChange = useCallback((busy: boolean) => { setCancelling(busy); onCancellationBusyChange?.(busy); }, [onCancellationBusyChange, setCancelling]);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    headingRef.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (recoverToList) {
      window.history.replaceState(window.history.state, "", "/workspaces");
      window.dispatchEvent(new PopStateEvent("popstate"));
      return;
    }
    if (!selected || isReviewOnlyPerps(selected) || requestedId !== selected.id) return;
    const next = new URLSearchParams(window.location.search);
    next.set("id", workspacePartnerId(selected));
    next.set("product", selected.kind);
    window.history.replaceState(window.history.state, "", `?${next.toString()}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, [recoverToList, selected, requestedId]);
  function update(changes: Record<string, string | null>) {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(changes)) if (value) next.set(key, value); else next.delete(key);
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
  const heading = address && !loading && !error && selected
    ? <SetupHeader request={selected} status={activationStatus} headingRef={headingRef} />
    : <h1 ref={headingRef} tabIndex={-1} className="text-lg font-semibold tracking-[-0.3px] focus:outline-none max-[767px]:text-base">My workspaces</h1>;
  const workspaceLoading = <div className="mt-5"><div className="mb-5">{navigation}</div><WorkspaceCardSkeleton label={reconnecting ? "Connecting your wallet" : "Loading workspace"} /></div>;
  return (
    <main id="workspaces-main" tabIndex={-1} className={cn("mx-auto mt-8 mb-10 flex-1 max-[767px]:mt-4 max-[720px]:w-[calc(100%-24px)]", (selected || (requestedId && loading)) && section === "analytics" ? "w-[min(1536px,calc(100%-40px))]" : "w-[min(900px,calc(100%-40px))]")}>
      {!requestedId || recoverToList || (selected && !loading && !error) ? heading : <h1 ref={headingRef} tabIndex={-1} className="sr-only">Workspace</h1>}
      {reconnecting ? requestedId ? workspaceLoading : <div className="mt-6"><ContentSkeleton label="Connecting your wallet" /></div> : !address ? (
        <div className="mt-8 rounded-[24px] border border-(--edge) bg-(--surface) px-6 py-12 text-center">
          <Wallet size={28} className="mx-auto text-(--muted)" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-semibold text-(--text)">Connect the wallet you set up with</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm text-(--muted)">Connect the owner wallet to see its workspaces.</p>
          <Button type="button" className="mt-5" disabled={!openConnectModal} onClick={openConnectModal}>Connect wallet</Button>
          <p className="mt-4 text-sm text-(--muted)">No workspace yet? <button type="button" onClick={onCreateSetup} className="min-h-11 border-0 bg-transparent p-0 font-medium text-(--link) hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--focus-ring)">Start one</button></p>
        </div>
      ) : <>
        {refreshError ? <p role="status" className="mt-5 rounded-xl border border-(--warning-border) bg-(--warning-bg) p-3 text-sm text-(--warning-text)">Couldn’t refresh your workspaces. Showing the last loaded data.</p> : null}
        {error ? <div role="alert" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-(--warning-border) bg-(--warning-bg) p-3 text-sm text-(--warning-text)">
          <span>{error}</span>
          <Button type="button" variant="secondary" size="sm" className="min-h-11" onClick={refresh} disabled={loading}>Try again</Button>
        </div> : null}
        {!error ? <>
        {loading ? requestedId ? workspaceLoading : <div className="mt-5"><ContentSkeleton label="Loading your workspaces" /></div>
          : (!requestedId || recoverToList) && requests.length > 0 ? (
            <ul className="mt-5 grid grid-cols-1 list-none gap-3 p-0 [&>li]:rounded-2xl [&>li]:border [&>li]:border-(--edge) [&>li]:bg-(--surface) [&>li>a]:rounded-2xl [&>li>a]:px-4 [&>li>a]:py-4" aria-label="Your workspaces">
              {requests.map(request => <WorkspacePreviewRow key={request.id} request={request} disabled={cancelling} menu={false} visible onSelect={() => {}} />)}
            </ul>
          ) : !selected ? (
            <div className="mt-8 rounded-[24px] border border-(--edge) bg-(--surface) px-6 py-14 text-center">
              <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-(--primary-soft) text-(--link)"><Inbox size={23} aria-hidden="true" /></span>
              <h2 className="mt-4 text-lg font-semibold text-(--text)">{requestedId ? "Workspace not found" : "No workspaces yet"}</h2>
              <p className="mt-2 text-sm text-(--muted)">{requestedId ? "Check the link or return to your workspaces." : "Create a workspace to get started with Spot or Perps."}</p>
              {requestedId ? (
                <Button asChild size="sm" className="mt-5 min-h-11 rounded-xl px-4 text-sm"><a href="/workspaces" onClick={navigateWithinApp}>My workspaces</a></Button>
              ) : canCreateWorkspace() ? <Button type="button" size="sm" disabled={cancelling} onClick={onCreateSetup} className="mt-5 min-h-11 rounded-xl px-4 text-sm"><Plus size={16} aria-hidden="true" />Create workspace</Button> : null}
            </div>
          ) : (
            <div className="mt-7 max-sm:mt-6">
              {!reviewOnly && section !== "analytics" ? <div className="mb-5">{navigation}</div> : null}
              <section aria-label={`${selected.appName} details`} className="min-w-0">
                {reviewOnly ? <RequestCard request={selected} /> : section === "analytics"
                  ? <SetupAnalytics key={selected.id} request={selected} navigation={navigation} registration={perps.isError ? undefined : perps.data} checkingRegistration={selected.kind === "perps" && perps.eligible && (perps.isPending || recheckingRegistration)} />
                  : <SetupDetail key={selected.id} request={selected} active={activationStatus === "ready"} configurationPending={configPending} websiteApproval={websiteApproval} registration={perps.isError ? undefined : perps.data} showReviewNote={selected.kind === "spot" && selected.status === "pending" && !spot.ready && !spot.isError && selected.notification === "telegram"} cancelling={cancelling} onCancelBusyChange={onCancelBusyChange} />}
              </section>
            </div>
          )}
        </> : null}
      </>}
    </main>
  );
}
