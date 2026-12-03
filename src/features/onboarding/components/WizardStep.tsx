import type { DepositCheck } from "../hooks/usePerpsFundingRequirement";
import { useOnboardingStore } from "../store";
import { InlineApiInstructions } from "./integration/InlineApiInstructions";
import { InlineLaunchInstructions } from "./integration/InlineLaunchInstructions";
import { DexNameStep } from "../steps/DexNameStep";
import { AppUrlStep } from "../steps/AppUrlStep";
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
  checkingFunding,
  depositCheck,
  onBack,
  onBusyChange,
  onSubmittingChange,
  onSelectNetwork,
  onFundingConfirmed,
  onCreator,
  onSpot,
}: {
  step: number;
  busy: boolean;
  /** Validation message for this step, set only after the user pressed Next. */
  stepError?: string;
  checkingFunding: boolean;
  depositCheck: DepositCheck;
  onBack?: () => void;
  onBusyChange: (busy: boolean) => void;
  onSubmittingChange: (busy: boolean) => void;
  onSelectNetwork: (chainId: number) => void;
  onFundingConfirmed: () => void;
  onCreator: () => void;
  onSpot: () => void;
}) {
  const integrationMode = useOnboardingStore(state => state.integrationMode);
  switch (onboardingSteps[step]?.id) {
    case "welcome":
      return <WelcomeStep onCreator={onCreator} onSpot={onSpot} />;
    case "build-ui":
      return integrationMode === "api" ? <InlineApiInstructions /> : <InlineLaunchInstructions compact />;
    case "dex-name":
      return <DexNameStep error={stepError} disabled={busy} />;
    case "app-url":
      return <AppUrlStep error={stepError} disabled={busy} />;
    case "integration-choice":
      return <IntegrationChoiceStep error={stepError} disabled={busy} />;
    case "networks":
      return <ChainStep error={stepError} disabled={busy} onSelect={onSelectNetwork} />;
    case "revenue":
      return <RevenueStep error={stepError} disabled={busy} onBusyChange={onBusyChange} />;
    case "terms":
      return <ReviewStep onSubmittingChange={onSubmittingChange} checkingFunding={checkingFunding} error={stepError} onBusyChange={onBusyChange} disabled={busy} onBack={onBack} onComplete={onFundingConfirmed} />;
    case "funding":
      return <DepositStep check={depositCheck} disabled={busy} onBack={onBack} onBusyChange={onBusyChange} />;
    default:
      return null;
  }
}
