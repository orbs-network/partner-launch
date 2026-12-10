import { AdminLink } from "../features/admin/AdminLink";
import { SETUPS_PATH } from "@/config/routes";
import { mockMode } from "@/features/onboarding/mock/mode";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { PageSkeleton } from "@/components/ContentSkeleton";
import { AppLayout } from "@/components/AppLayout";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { SetupVisibilityContext } from "../features/onboarding/setup-visibility-context";
import { SetupRouter } from "../features/onboarding/SetupRouter";
import { LoginButton, LoginFeedback, useDemoLogin } from "../features/login";
import { SetupsPage } from "../features/pending-requests/SetupsPage";
import { usePathLocation, useSearchLocation } from "@/hooks/useSearchLocation";
import { HeaderPendingRequestsButton } from "../features/pending-requests/HeaderPendingRequestsButton";
import { WalletRequestsProvider } from "../features/pending-requests/WalletRequestsProvider";
import { openWorkspaces } from "../features/pending-requests/workspace-location";
import { WalletApprovalNotifications } from "../features/pending-requests/WalletApprovalNotifications";
import type { DemoLogin } from "../features/login/hooks/useDemoLogin";
import { useLoginConnection } from "../features/login/hooks/useLoginConnection";
import { toast } from "sonner";
import { getPendingDeposit, useOnboardingStore } from "../features/onboarding/store";
import { INTEGRATION_CHOICE_STEP, WELCOME_STEP } from "../features/onboarding/onboarding-steps";
import { PendingProductLaunch } from "../features/onboarding/components/PendingProductLaunch";
import { openPendingProductLaunch, pendingLaunchProduct, type LaunchProduct } from "../features/onboarding/pending-product-launch";
import { withReferralDebug } from "../features/onboarding/perps-referral-policy";
import { useExistingAffiliate } from "../features/onboarding/hooks/useExistingAffiliate";
import { HomePage } from "../features/onboarding/HomePage";

// The workspace is only reachable after wallet login; keep it out of the first download.
const AuthenticatedWorkspace = lazy(() => import("./AuthenticatedWorkspace").then((m) => ({ default: m.AuthenticatedWorkspace })));
const AdminPage = lazy(() => import("../features/admin/AdminPage").then(m => ({ default: m.AdminPage })));

export function App() {
  const search = useSearchLocation();
  const pathname = usePathLocation();
  const workspaceId = /^\/(?:admin\/workspaces?|workspaces)\/([^/]+)\/?$/.exec(pathname)?.[1];
  const deposits = pathname === "/admin/deposits" || pathname === "/deposits";
  if (workspaceId || deposits || pathname === "/admin/setups" || pathname === "/admin" || new URLSearchParams(search).get("admin") === "true") {
    return <Suspense fallback={<AppLayout showWallet={false}><main id="main" className="mx-auto w-[min(900px,calc(100%-40px))] flex-1"><PageSkeleton label="Loading admin page" /></main></AppLayout>}><AdminPage deposits={deposits} workspaceId={workspaceId} /><Toaster /></Suspense>;
  }
  return <><PortalApp />{mockMode && <aside aria-label="Mock mode" title="Wallet signatures only. No funds move or setups are submitted." className="pointer-events-none fixed bottom-[max(12px,env(safe-area-inset-bottom))] left-3 z-[60] rounded-full border border-(--edge) bg-(--surface) px-3 py-1 text-xs font-semibold text-(--link) shadow-sm">Mock</aside>}</>;
}

function PortalApp() {
  useExistingAffiliate();
  const [view, setView] = useState<"setup" | "manage">("setup");
  const [requestCancellationBusy, setRequestCancellationBusy] = useState(false);
  const [showHome, setShowHome] = useState(() => !!window.history.state?.portalWelcome);
  const setupsView = usePathLocation() === SETUPS_PATH;
  const auth = useDemoLogin(() => { if (window.location.pathname !== SETUPS_PATH) setView("manage"); });
  const createSetup = (product?: LaunchProduct) => {
    if (requestCancellationBusy || auth.busy || auth.walletConnecting) return;
    if (getPendingDeposit(useOnboardingStore.getState())) {
      toast.error("Wait for the pending deposit to finish before starting a new setup.");
      return;
    }
    setView("setup");
    setShowHome(true);
    if (product) { openPendingProductLaunch(product); return; }
    window.history.pushState({ portalHome: true, portalWelcome: true }, "", withReferralDebug("/"));
    window.dispatchEvent(new PopStateEvent("popstate", { state: window.history.state }));
  };
  useEffect(() => {
    const goHome = (event: Event) => {
      event.preventDefault();
      if (requestCancellationBusy || auth.busy || auth.walletConnecting) return;
      const onAccepted = (event as CustomEvent<{ onAccepted?: () => void }>).detail?.onAccepted;
      onAccepted?.();
      setView("setup");
      setShowHome(true);
      window.history.pushState({ portalHome: true, portalWelcome: true }, "", withReferralDebug("/"));
      window.dispatchEvent(new PopStateEvent("popstate", { state: window.history.state }));
    };
    window.addEventListener("portal-home", goHome);
    return () => window.removeEventListener("portal-home", goHome);
  }, [requestCancellationBusy, auth.busy, auth.walletConnecting, view]);
  useEffect(() => {
    const restore = (event: PopStateEvent) => {
      if (event.state?.portalWelcome) setShowHome(true);
      else if (window.location.pathname !== SETUPS_PATH) setShowHome(false);
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  const chooseProduct = (product: "spot" | "perps") => {
    if (requestCancellationBusy || auth.busy || auth.walletConnecting) return;
    if (product === "perps") {
      const draft = useOnboardingStore.getState();
      if (draft.step === WELCOME_STEP && !draft.completed) {
        if (!draft.launchPath) draft.setLaunchPath("creator");
        useOnboardingStore.getState().setStep(INTEGRATION_CHOICE_STEP);
      }
    }
    setShowHome(false);
    const mode = pendingLaunchProduct() === product ? "replaceState" : "pushState";
    window.history[mode]({ portalHome: true }, "", withReferralDebug(`/?setup=${product}`));
    window.dispatchEvent(new PopStateEvent("popstate", { state: window.history.state }));
  };
  const requestInFlightRef = useRef(false);
  const onRequestsConnected = useCallback(() => { requestInFlightRef.current = false; openWorkspaces(); }, []);
  const onRequestsConnectError = useCallback((message: string) => { toast.error(message); }, []);
  const { requestLogin: requestConnection } = useLoginConnection({ operationInFlightRef: requestInFlightRef, onLogin: onRequestsConnected, onError: onRequestsConnectError });
  const openRequests = () => { if (requestInFlightRef.current) return; requestInFlightRef.current = true; requestConnection(); };
  const headerTrigger = (disabled: boolean) => <><AdminLink disabled={disabled || requestCancellationBusy || auth.busy || auth.walletConnecting} /><HeaderPendingRequestsButton active={setupsView} onOpen={openRequests} onCreate={createSetup} disabled={disabled || requestCancellationBusy || auth.busy || auth.walletConnecting} /></>;
  return <WalletRequestsProvider><WalletApprovalNotifications /><PortalContent auth={auth} view={view} setView={setView} showHome={showHome && !setupsView} onChooseProduct={chooseProduct} onPendingRequests={openWorkspaces} headerTrigger={headerTrigger} setupsPage={setupsView ? <SetupsPage onCancellationBusyChange={setRequestCancellationBusy} onCreateSetup={() => createSetup()} /> : null} /><Toaster /></WalletRequestsProvider>;
}

function PortalContent({ auth, view, setView, showHome, onChooseProduct, onPendingRequests, headerTrigger, setupsPage }: {
  auth: DemoLogin;
  view: "setup" | "manage";
  setView: (view: "setup" | "manage") => void;
  showHome: boolean;
  onChooseProduct: (product: "spot" | "perps") => void;
  onPendingRequests: (id: string, product: "perps" | "spot") => void;
  headerTrigger: (disabled: boolean) => ReactNode;
  setupsPage: ReactNode;
}) {
  // Sign-in is asked for only where it is needed, and always opens the workspace overview.
  const openWorkspace = () => {
    const next = new URLSearchParams(window.location.search);
    next.delete("page");
    window.history.replaceState(window.history.state, "", `?${next.toString()}`);
    // An open workspace follows the URL; the setup view ignores the page parameter.
    if (view === "manage") window.dispatchEvent(new PopStateEvent("popstate"));
    auth.login();
  };
  const accountAuth = { ...auth, login: openWorkspace };
  const [workspacePartner, setWorkspacePartner] = useState<{ sessionKey: string; partnerId: string | null } | null>(null);
  const sessionKey = auth.session ? `${auth.session.address.toLowerCase()}:${auth.session.nonce}` : null;
  const onPartnerChange = useCallback((partnerId: string | null) => {
    if (sessionKey) setWorkspacePartner({ sessionKey, partnerId });
  }, [sessionKey]);
  const partnerId = auth.isLoggedIn && workspacePartner?.sessionKey === sessionKey ? workspacePartner?.partnerId : null;
  const walletBusy = auth.busy || auth.walletConnecting;
  const logout = () => { auth.logout(); setWorkspacePartner(null); setView("setup"); };
  // Keep the sign-out control in the existing workspace and feedback during sign-in.
  const showAccount = auth.signing || auth.restoring || view === "manage";
  const header = (disabled = false) => (
    <>{headerTrigger(disabled)}{showAccount ? <LoginButton auth={accountAuth} managing={view === "manage"} disabled={disabled} onLogout={logout} partnerId={partnerId} /> : null}</>
  );
  const notice = <LoginFeedback auth={auth} />;
  const content = auth.restoring ? (
      <AppLayout headerActions={header(true)} notice={notice} hideDisconnectedWallet>
        <PageSkeleton label={auth.walletConnecting ? "Connecting your wallet" : "Restoring your session"} />
      </AppLayout>
    ) : view === "setup" ? (
    <SetupRouter onStartPerps={() => onChooseProduct("perps")} renderHeaderActions={header} notice={notice} externalBusy={walletBusy} onPendingRequests={onPendingRequests} />
  ) : (
    <AppLayout headerActions={header()} notice={notice}>
      {auth.isLoggedIn && auth.session ? (
        <Suspense fallback={<PageSkeleton />}>
          <AuthenticatedWorkspace key={auth.session.nonce} session={auth.session} onPartnerChange={onPartnerChange} />
        </Suspense>
      ) : (
        <main id="main" className="mx-auto my-16 grid w-[min(480px,calc(100%-32px))] gap-[22px] rounded-[25px] border border-(--edge) bg-(--surface) p-8">
          <span className="inline-flex items-center gap-1 rounded-[7px] bg-(--tint-bg) px-1.5 py-1 text-[10px] whitespace-nowrap text-(--link)">dPERPS setup</span>
          <h1 className="text-[28px] tracking-[-0.8px]">Open your creator setup</h1>
          <p className="leading-[1.7] text-(--muted)">Sign in with your wallet to open your partner setup and manage your DEX.</p>
          <Button type="button" onClick={openWorkspace} disabled={walletBusy}>
            Log in with wallet
          </Button>
        </main>
      )}
    </AppLayout>
  );
  const launchProduct = showHome ? pendingLaunchProduct() : undefined;
  const setupVisible = auth.restoring || (!setupsPage && !showHome);
  return <>
    <div hidden={!setupVisible}><SetupVisibilityContext value={setupVisible}>{content}</SetupVisibilityContext></div>
    {setupsPage && !auth.restoring ? <AppLayout mainId="workspaces-main" headerActions={header()} notice={notice}>{setupsPage}</AppLayout> : null}
    {showHome && !auth.restoring ? <AppLayout mainId="welcome-main" headerActions={header()} notice={notice}>{launchProduct ? <PendingProductLaunch product={launchProduct} onChoose={onChooseProduct} /> : <HomePage mainId="welcome-main" onSpot={() => onChooseProduct("spot")} onPerps={() => onChooseProduct("perps")} />}</AppLayout> : null}
  </>;
}
