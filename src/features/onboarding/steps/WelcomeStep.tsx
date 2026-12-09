import { useContext } from "react";
import { SetupVisibilityContext } from "../setup-visibility-context";
import { ArrowLeftRight, ArrowRight } from "lucide-react";
import { SPOT_ONBOARDING_ENABLED } from "@/config/spot-onboarding";
import { useAccount } from "wagmi";
import { useWalletRequests } from "@/features/pending-requests/wallet-requests-context";
import { openExistingWorkspace } from "@/features/pending-requests/workspace-location";
import { PerpsLaunchChoice } from "../components/PerpsLaunchChoice";
import { openPendingProductLaunch } from "../pending-product-launch";
import { Button } from "@/components/ui/button";

export function WelcomeStep({ onCreator, onSpot }: {
  onCreator: () => void;
  onSpot?: () => void;
}) {
  const { loading, workspaceFor, error } = useWalletRequests();
  const { isConnecting, isReconnecting } = useAccount();
  const checking = loading || isConnecting || isReconnecting;
  const visible = useContext(SetupVisibilityContext);
  if (!visible) return null;
  function launch(product: "perps" | "spot") {
    if (checking || error) { openPendingProductLaunch(product); return; }
    const existing = workspaceFor(product);
    if (existing) { openExistingWorkspace(existing); return; }
    if (product === "perps") onCreator();
    else onSpot?.();
  }
  return (
    <section aria-labelledby="creator-welcome-title" className="py-1">
      <h1 id="creator-welcome-title" tabIndex={-1} className="text-[46px] leading-[1.08] font-semibold tracking-[-1.9px] text-(--text) focus:outline-none max-[480px]:text-[39px] max-[480px]:tracking-[-1.5px] max-[370px]:text-[35px]">
        Launch your own DEX.<br />
        <span className="text-(--link)">Earn trading fees.</span>
      </h1>
      <p className="mt-4 max-w-[440px] text-[15px] leading-[1.75] text-(--secondary-text) max-[480px]:text-sm">
        Launch a DEX under your brand. Set your fees and earn from every trade.
      </p>
      <div className="mt-8 grid gap-3 max-[480px]:mt-7">
        <PerpsLaunchChoice onClick={() => launch("perps")} />
        <Button
          type="button"
          variant="secondary"
          className="min-h-[78px] w-full justify-between gap-3 rounded-[20px] bg-(--control-bg) px-5 py-4 text-left whitespace-normal max-[720px]:px-4"
          disabled={!SPOT_ONBOARDING_ENABLED}
          aria-label={SPOT_ONBOARDING_ENABLED ? "Launch spot" : "Spot, coming soon"}
          aria-describedby="spot-path-description"
          onClick={() => launch("spot")}
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-(--primary-soft) text-(--link)"><ArrowLeftRight size={21} aria-hidden="true" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] leading-[1.5] font-semibold text-(--text) max-[370px]:text-sm">{SPOT_ONBOARDING_ENABLED ? "Launch spot" : "Spot"}</span>
            <span id="spot-path-description" className="mt-1 block text-sm leading-[1.5] font-normal text-(--muted)">Bring advanced spot trading to your DEX.</span>
          </span>
          {SPOT_ONBOARDING_ENABLED ? <ArrowRight size={18} className="text-(--muted)" aria-hidden="true" /> : (
            <span className="shrink-0 rounded-full bg-(--surface) px-2.5 py-1 text-[13px] font-medium text-(--secondary-text)">Coming soon</span>
          )}
        </Button>
      </div>
    </section>
  );
}
