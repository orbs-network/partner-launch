import type { useReviewAffiliate } from "../hooks/useReviewAffiliate";
import { useRevenueWallet } from "../hooks/useRevenueWallet";
import type { DepositCheck } from "../hooks/usePerpsFundingRequirement";
import { useOnboardingStore } from "../store";
import { InlineApiInstructions } from "./integration/InlineApiInstructions";
import { InlineLaunchInstructions } from "./integration/InlineLaunchInstructions";
import { AppUrlStep } from "../steps/AppUrlStep";
import { DexNameStep } from "../steps/DexNameStep";
import { IntegrationChoiceStep } from "../steps/IntegrationChoiceStep";
import { ChainStep } from "../steps/ChainStep";
import { RevenueStep } from "../steps/RevenueStep";
import { ReviewStep } from "../steps/ReviewStep";
import { DepositStep } from "../steps/DepositStep";
import { WelcomeStep } from "../steps/WelcomeStep";
import { onboardingSteps } from "../onboarding-steps";

export function WizardStep({
  step,
  busy,
  stepError = "",
  affiliate,
  depositCheck,
  onBack,
  onBusyChange,
  onSubmittingChange,
  onSelectNetwork,
  onComplete,
  onCreator,
  onSpot,
}: {
  step: number;
  busy: boolean;
  /** Validation message for this step, set only after the user pressed Next. */
  stepError?: string;
  affiliate: ReturnType<typeof useReviewAffiliate>;
  depositCheck: DepositCheck;
  onBack?: () => void;
  onBusyChange: (busy: boolean) => void;
  onSubmittingChange: (busy: boolean) => void;
  onSelectNetwork: (chainId: number) => void;
  onComplete: () => void;
  onCreator: () => void;
  onSpot: () => void;
}) {
  const integrationMode = useOnboardingStore(state => state.integrationMode);
  useRevenueWallet(step, busy);
  switch (onboardingSteps[step]?.id) {
    case "welcome":
      return <WelcomeStep onCreator={onCreator} onSpot={onSpot} />;
    case "build-ui":
      return integrationMode === "api" ? <InlineApiInstructions /> : <>
        <InlineLaunchInstructions compact />
        <div className="mt-5"><AppUrlStep error={stepError} disabled={busy} /></div>
      </>;
    case "dex-name":
      return <DexNameStep error={stepError} disabled={busy} />;
    case "integration-choice":
      return <IntegrationChoiceStep conflictingCode={affiliate.conflictingCode} error={stepError} disabled={busy} />;
    case "networks":
      return <ChainStep error={stepError} disabled={busy} onSelect={onSelectNetwork} />;
    case "revenue":
      return <RevenueStep error={stepError} disabled={busy} />;
    case "terms":
      return <ReviewStep affiliate={affiliate} depositCheck={depositCheck} error={stepError} disabled={busy} onBack={onBack} />;
    case "funding":
      return <DepositStep onComplete={onComplete} onSubmittingChange={onSubmittingChange} check={depositCheck} needsDexId={affiliate.needsDexId} disabled={busy} onBack={onBack} onBusyChange={onBusyChange} />;
    default:
      return null;
  }
}
