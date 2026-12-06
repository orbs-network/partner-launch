import { lazy, Suspense, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { useAccount } from "wagmi";
import { SPOT_ONBOARDING_ENABLED } from "@/config/spot-onboarding";
import { HomePage } from "./HomePage";
import { safeStorage } from "./state/storage";
import { SPOT_DRAFT_KEY } from "./spot/spot-setup";
import { PageSkeleton } from "@/components/ContentSkeleton";
import { OnboardingLayout } from "./components/OnboardingLayout";
import { OnboardingWizard } from "./OnboardingWizard";
import { useOnboardingStore } from "./store";
import { INTEGRATION_CHOICE_STEP, WELCOME_STEP } from "./onboarding-steps";

const SpotSetup = lazy(() => import("./spot/SpotSetup").then((module) => ({ default: module.SpotSetup })));

function spotSelected(): boolean {
  return new URL(window.location.href).searchParams.get("setup") === "spot";
}

export function SetupRouter(props: {
  renderHeaderActions?: (busy: boolean) => ReactNode;
  notice?: ReactNode;
  externalBusy?: boolean;
  onPendingRequests?: (id: string, product: "perps" | "spot") => void;
  onStartPerps: () => void;
}) {
  const [spot, setSpot] = useState(spotSelected);
  const { address, status } = useAccount();
  const [formVersion, setFormVersion] = useState(0);
  useLayoutEffect(() => {
    if (status !== "connected" || !address || (spot && !SPOT_ONBOARDING_ENABLED)) return;
    const key = spot ? "partner-portal-spot-draft-wallet" : "partner-portal-perps-draft-wallet";
    const wallet = address.toLowerCase();
    const previous = safeStorage.getItem(key);
    safeStorage.setItem(key, wallet);
    if (!previous || previous === wallet) return;
    if (spot) {
      safeStorage.removeItem(SPOT_DRAFT_KEY);
    } else {
      const draft = useOnboardingStore.getState();
      const inPerps = draft.step !== WELCOME_STEP || draft.completed || new URLSearchParams(window.location.search).get("setup") === "perps";
      // Recovery records include the payer and network. Retain their lookup scope across an account switch.
      const recoveryScope = draft.perpsDepositScope;
      draft.reset();
      if (recoveryScope) draft.setPerpsDepositScope(recoveryScope);
      if (inPerps) {
        draft.setLaunchPath("creator");
        draft.setStep(INTEGRATION_CHOICE_STEP);
      }
    }
    // Reset open dialogs, local validation, and navigation intents together with the draft.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFormVersion(version => version + 1);
  }, [address, spot, status]);
  useEffect(() => {
    const restore = (event: PopStateEvent) => { if (window.location.pathname !== "/workspaces" && !event.state?.portalWelcome) setSpot(spotSelected()); };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  // Choosing or leaving Spot adds a history entry so the phone's Back gesture can undo it.
  function selectSpot(value: boolean, mode: "push" | "replace" = "push") {
    const url = new URL(window.location.href);
    if (value) url.searchParams.set("setup", "spot");
    else url.searchParams.delete("setup");
    if (mode === "push") window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
    setSpot(value);
  }
  function returnToWelcome() {
    // Navigate to setup choices while retaining the independent Perps details.
    useOnboardingStore.getState().setStep(WELCOME_STEP);
    selectSpot(false, "replace");
  }
  if (spot && !SPOT_ONBOARDING_ENABLED) return (
    <OnboardingLayout headerActions={props.renderHeaderActions?.(props.externalBusy ?? false)} notice={props.notice} hideDisconnectedWallet>
      <HomePage onPerps={props.onStartPerps} />
    </OnboardingLayout>
  );
  if (spot) return (
    <Suspense fallback={<OnboardingLayout headerActions={props.renderHeaderActions?.(props.externalBusy ?? false)} notice={props.notice} hideDisconnectedWallet><PageSkeleton label="Loading Spot setup" /></OnboardingLayout>}>
      <SpotSetup key={formVersion} {...props} onExit={() => selectSpot(false)} onStartOver={returnToWelcome} />
    </Suspense>
  );
  return <PerpsEntry key={formVersion} {...props} onSpot={() => selectSpot(true)} />;
}

function PerpsEntry(props: Parameters<typeof OnboardingWizard>[0]) {
  const [ready, setReady] = useState(() => {
    const current = useOnboardingStore.getState();
    return new URL(window.location.href).searchParams.get("setup") !== "perps" || current.step !== WELCOME_STEP || current.completed;
  });
  useEffect(() => {
    if (ready) return;
    let active = true;
    const unsubscribe = useOnboardingStore.subscribe(state => {
      if (state.step !== WELCOME_STEP || state.completed) setReady(true);
    });
    const current = useOnboardingStore.getState();
    if (new URL(window.location.href).searchParams.get("setup") === "perps" && current.step === WELCOME_STEP && !current.completed) {
      if (!current.launchPath) current.setLaunchPath("creator");
      useOnboardingStore.getState().setStep(INTEGRATION_CHOICE_STEP);
    } else {
      queueMicrotask(() => { if (active) setReady(true); });
    }
    return () => { active = false; unsubscribe(); };
  }, [ready]);
  if (!ready) return <OnboardingLayout headerActions={props.renderHeaderActions?.(props.externalBusy ?? false)} notice={props.notice} hideDisconnectedWallet><PageSkeleton label="Loading Perps setup" /></OnboardingLayout>;
  return <OnboardingWizard {...props} />;
}
