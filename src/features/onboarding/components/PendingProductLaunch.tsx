import { useEffect } from "react";
import { useAccount } from "wagmi";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LaunchStepSkeleton } from "./LaunchStepSkeleton";
import { useWalletRequests } from "@/features/pending-requests/wallet-requests-context";
import { openExistingWorkspace } from "@/features/pending-requests/workspace-location";
import { INTEGRATION_CHOICE_STEP, onboardingSteps } from "../onboarding-steps";
import { pendingLaunchProduct, type LaunchProduct } from "../pending-product-launch";
import { spotSteps } from "../spot/spot-setup";
import { SetupLabel } from "./SetupLabel";

export function PendingProductLaunch({ product, onChoose }: {
  product: LaunchProduct;
  onChoose: (product: LaunchProduct) => void;
}) {
  const { isConnecting, isReconnecting } = useAccount();
  const { loading, error, refresh, workspaceFor } = useWalletRequests();
  const checking = isConnecting || isReconnecting || loading;
  const workspace = workspaceFor(product);
  useEffect(() => {
    if (checking || error || pendingLaunchProduct() !== product) return;
    if (workspace) openExistingWorkspace(workspace);
    else onChoose(product);
  }, [checking, error, product, workspace, onChoose]);
  const step = product === "spot" ? spotSteps[0] : onboardingSteps[INTEGRATION_CHOICE_STEP];
  return <main id="welcome-main" className="mx-auto mt-[38px] mb-8 w-[min(640px,calc(100%-40px))] flex-1 max-[767px]:mt-3">
    {checking ? <LaunchStepSkeleton product={product} label="Checking your workspaces" onBack={() => window.history.back()} /> : <Card className="p-8 max-[720px]:rounded-3xl max-[720px]:p-[21px]">
      <SetupLabel product={product} />
      <h1 className="text-[31px] font-semibold tracking-[-1px] max-[720px]:text-[28px]">{step.title}</h1>
      {error ? <div role="alert" className="mt-5 grid justify-items-start gap-3">
        <p>Couldn’t check your workspaces.</p>
        <Button type="button" onClick={refresh}>Try again</Button>
      </div> : null}
      <Button className="mt-4" type="button" variant="ghost" onClick={() => window.history.back()}>Back</Button>
    </Card>}
  </main>;
}
