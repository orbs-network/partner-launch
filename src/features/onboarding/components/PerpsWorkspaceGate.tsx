import { openPendingProductLaunch } from "../pending-product-launch";
import { useWorkspaceSuggestion } from "@/features/pending-requests/useWorkspaceSuggestion";
import type { useReviewAffiliate } from "../hooks/useReviewAffiliate";
import { useOnboardingStore } from "../store";
import { useContext, type ReactNode } from "react";
import { SetupVisibilityContext } from "../setup-visibility-context";
import { LaunchReferralStatus } from "./LaunchReferralStatus";
import { useAccount } from "wagmi";
import { ArrowRight, Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ContentSkeleton } from "@/components/ContentSkeleton";
import { navigateWithinApp } from "@/hooks/useSearchLocation";
import { useWalletRequests } from "@/features/pending-requests/wallet-requests-context";
import { workspaceHref } from "@/features/pending-requests/workspace-location";

/** Check after wallet connection without discarding the in-progress setup. */
export function PerpsWorkspaceGate({ children, enabled, affiliate, onBackToWelcome }: { children: ReactNode; enabled: boolean; onBackToWelcome?: () => void; affiliate: ReturnType<typeof useReviewAffiliate> }) {
  const suggestion = useWorkspaceSuggestion();
  const visible = useContext(SetupVisibilityContext);
  const { isConnected, isConnecting, isReconnecting } = useAccount();
  const { workspaceFor, loading, error, refresh } = useWalletRequests();
  const receipt = useOnboardingStore(state => state.setupRequestReceipt);
  if (!enabled) return children;
  if (isConnecting || isReconnecting) return <ContentSkeleton label="Connecting your wallet" />;
  if (!isConnected) return children;
  if (loading) return <ContentSkeleton label="Checking your workspaces" />;
  const workspace = workspaceFor("perps");
  if (!error && (!workspace || ((receipt?.notification === "telegram" || receipt?.transport === "server") && workspace.id === receipt.requestId))) {
    if (onBackToWelcome && affiliate.conflictingCode) return visible ? children : null;
    if (onBackToWelcome && (affiliate.checkingReferral || affiliate.referralUnavailable)) {
      return visible ? <LaunchReferralStatus affiliate={affiliate} onBack={onBackToWelcome} /> : null;
    }
    if (affiliate.checkingReferral) return <ContentSkeleton label="Checking wallet referral" />;
    if (affiliate.conflictingCode || affiliate.referralUnavailable) return (
      <section role="alert" className="rounded-[32px] border border-(--panel-border) bg-(--surface) p-8 max-[720px]:rounded-3xl max-[720px]:p-[21px]">
        <h1 className="text-2xl font-semibold text-(--text)">{affiliate.conflictingCode ? "This wallet already has a referral code" : "Couldn’t check your wallet’s referral"}</h1>
        {affiliate.conflictingCode ? <p className="mt-2 text-sm leading-relaxed text-(--muted)">
          This wallet is linked to <strong>{affiliate.conflictingCode}</strong>. Disconnect it using the wallet menu, then connect a different wallet to launch perpetuals.
        </p> : <Button type="button" className="mt-5" onClick={affiliate.retry}>Try again</Button>}
      </section>
    );
    return children;
  }
  return <section aria-labelledby="perps-workspace-gate-title" className="rounded-[32px] border border-(--panel-border) bg-(--surface) p-8 max-[720px]:rounded-3xl max-[720px]:p-[21px]">
    <span className="flex size-11 items-center justify-center rounded-xl bg-(--primary-soft) text-(--link)"><Layers size={21} aria-hidden="true" /></span>
    <h1 id="perps-workspace-gate-title" className="mt-5 text-2xl font-semibold text-(--text)">{workspace ? "You already have a Perps workspace" : "Couldn’t check your workspaces"}</h1>
    <p className="mt-2 text-sm leading-relaxed text-(--muted)">{workspace ? <>Continue with <strong className="font-medium text-(--text)">{workspace.appName}</strong> to manage your workspace.</> : "Check your connection and try again before continuing."}</p>
    {workspace ? <div className="mt-6 flex flex-wrap gap-3"><Button asChild className="min-h-11"><a href={workspaceHref(workspace)} onClick={navigateWithinApp}>Open workspace <ArrowRight size={16} aria-hidden="true" /></a></Button>
      {suggestion && <Button type="button" variant="secondary" className="min-h-11" onClick={() => openPendingProductLaunch(suggestion.product)}>{suggestion.label}</Button>}
    </div> : <Button type="button" onClick={refresh} className="mt-6 min-h-11">Try again</Button>}
  </section>;
}
