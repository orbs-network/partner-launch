import { useOnboardingStore } from "../store";
import type { ReactNode } from "react";
import { useAccount } from "wagmi";
import { ArrowRight, Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ContentSkeleton } from "@/components/ContentSkeleton";
import { navigateWithinApp } from "@/hooks/useSearchLocation";
import { useWalletRequests } from "@/features/pending-requests/wallet-requests-context";
import { workspaceHref } from "@/features/pending-requests/workspace-location";

/** Check after wallet connection without discarding the in-progress setup. */
export function PerpsWorkspaceGate({ children, enabled }: { children: ReactNode; enabled: boolean }) {
  const { isConnected, isConnecting, isReconnecting } = useAccount();
  const { requests, hasPerpsWorkspace, loading, error, refresh } = useWalletRequests();
  const receipt = useOnboardingStore(state => state.setupRequestReceipt);
  if (!enabled) return children;
  if (isConnecting || isReconnecting) return <ContentSkeleton label="Connecting your wallet" />;
  if (!isConnected) return children;
  if (loading) return <ContentSkeleton label="Checking your workspaces" />;
  const workspace = requests.find(request => request.kind === "perps");
  if (!error && (!hasPerpsWorkspace || (receipt?.notification === "telegram" && workspace?.id === receipt.requestId))) return children;
  return <section aria-labelledby="perps-workspace-gate-title" className="rounded-[32px] border border-(--panel-border) bg-(--surface) p-8 max-[720px]:rounded-3xl max-[720px]:p-[21px]">
    <span className="flex size-11 items-center justify-center rounded-xl bg-(--primary-soft) text-(--link)"><Layers size={21} aria-hidden="true" /></span>
    <h1 id="perps-workspace-gate-title" className="mt-5 text-2xl font-semibold text-(--text)">{hasPerpsWorkspace ? "You already have a Perps workspace" : "Couldn’t check your workspaces"}</h1>
    <p className="mt-2 text-sm leading-relaxed text-(--muted)">{workspace ? <>Continue with <strong className="font-medium text-(--text)">{workspace.appName}</strong> to manage your Perps setup.</> : hasPerpsWorkspace ? "Open My workspaces to manage your Perps setup." : "Check your connection and try again before continuing."}</p>
    {hasPerpsWorkspace ? <Button asChild className="mt-6 min-h-11"><a href={workspace ? workspaceHref(workspace) : "/setups"} onClick={navigateWithinApp}>Open workspace <ArrowRight size={16} aria-hidden="true" /></a></Button> : <Button type="button" onClick={refresh} className="mt-6 min-h-11">Try again</Button>}
  </section>;
}
