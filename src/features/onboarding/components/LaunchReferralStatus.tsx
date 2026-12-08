import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LaunchStepSkeleton } from "./LaunchStepSkeleton";
import type { useReviewAffiliate } from "../hooks/useReviewAffiliate";
import { INTEGRATION_CHOICE_STEP, onboardingSteps } from "../onboarding-steps";
import { WizardIntro } from "./WizardIntro";

export function LaunchReferralStatus({ affiliate, onBack }: {
  affiliate: ReturnType<typeof useReviewAffiliate>;
  onBack: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  if (affiliate.checkingReferral) return <LaunchStepSkeleton product="perps" label="Checking wallet referral" onBack={onBack} />;
  return <Card className="block rounded-[32px] pt-5 max-[720px]:rounded-3xl">
    <WizardIntro {...onboardingSteps[INTEGRATION_CHOICE_STEP]} headingRef={heading} />
    <div className="grid gap-3 px-8 py-6 max-[720px]:px-[21px]">
      {affiliate.referralUnavailable ? <>
        <p role="alert" className="text-sm text-(--danger)">Couldn’t check your wallet’s referral.</p>
        <Button type="button" onClick={affiliate.retry}>Try again</Button>
      </> : null}
      <Button type="button" variant="ghost" className="justify-self-start" onClick={onBack}>Back</Button>
    </div>
  </Card>;
}
