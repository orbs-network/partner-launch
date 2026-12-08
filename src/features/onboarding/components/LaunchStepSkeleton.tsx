import { useRef } from "react";
import { ArrowLeft, Code2, Globe, LayoutTemplate } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { INTEGRATION_CHOICE_STEP, onboardingSteps } from "../onboarding-steps";
import type { LaunchProduct } from "../pending-product-launch";
import { spotSteps } from "../spot/spot-setup";
import { SetupLabel } from "./SetupLabel";
import { WizardIntro } from "./WizardIntro";

export function LaunchStepSkeleton({ product, label, onBack }: {
  product: LaunchProduct;
  label: string;
  onBack: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  return <Card className="overflow-hidden max-[720px]:rounded-3xl">
    <div aria-hidden="true" className="flex h-[67px] items-center justify-between px-8 pt-[23px] max-[720px]:h-[54px] max-[720px]:px-[21px] max-[720px]:pt-2.5">
      <Skeleton className="h-1.5 w-40 max-w-1/2" />
      <Skeleton className="h-6 w-14 rounded-full" />
    </div>
    {product === "perps" ? <WizardIntro {...onboardingSteps[INTEGRATION_CHOICE_STEP]} headingRef={heading} /> :
      <div className="px-8 pt-3 max-[720px]:px-[21px] max-[720px]:pt-2.5">
        <SetupLabel product="spot" />
        <h1 className="text-[31px] leading-[1.25] font-semibold tracking-[-1px] max-[720px]:text-[28px]">{spotSteps[0].title}</h1>
        <p className="mt-3 text-[15px] leading-[1.7] text-(--muted) max-[720px]:text-sm">{spotSteps[0].intro}</p>
      </div>}
    <div className="px-8 pt-6 pb-7 max-[720px]:px-[21px] max-[720px]:pb-6">
      <div role="status" aria-label={label} aria-busy="true" className="grid gap-3">
        {[LayoutTemplate, Code2].map((Icon, index) => (
          <div key={index} aria-hidden="true" className="flex items-start gap-4 rounded-[20px] border border-(--edge) bg-(--control-bg) p-5 max-[480px]:gap-3 max-[480px]:p-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-(--primary-soft) text-(--link)"><Icon size={21} /></span>
            <div className="min-w-0 flex-1 py-1">
              <Skeleton className={index === 0 ? "h-3.5 w-32 max-w-full" : "h-3.5 w-40 max-w-full"} />
              <Skeleton className="mt-3.5 h-2.5 w-full" />
              <Skeleton className={index === 0 ? "mt-2 h-2.5 w-3/4" : "mt-2 h-2.5 w-4/5"} />
              <Skeleton className="mt-4 h-2 w-2/5" />
              {index === 0 && <Skeleton className="mt-6 ml-auto h-2 w-24 sm:hidden" />}
            </div>
            <span className="mt-1 size-5 shrink-0 rounded-full border border-(--progress-track)" />
          </div>
        ))}
        <div aria-hidden="true" className="flex min-h-16 items-center gap-3 px-4">
          <Globe size={20} className="text-(--link)" />
          <Skeleton className="h-3 w-32 max-w-1/2" />
          <Skeleton className="ml-auto h-3 w-16" />
        </div>
      </div>
      <div className="mt-6 flex items-center gap-3">
        <Button type="button" variant="ghost" className="min-w-[85px] text-[13px]" onClick={onBack}><ArrowLeft size={18} aria-hidden="true" />Back</Button>
        <Skeleton className="h-[51px] flex-1 rounded-[19px] bg-(--control-bg)" />
      </div>
    </div>
  </Card>;
}
