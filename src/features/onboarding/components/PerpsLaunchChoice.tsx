import { ArrowRight, Rocket } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PerpsLaunchChoice({ onClick }: { onClick: () => void }) {
  return (
    <Button
      type="button"
      className="min-h-[88px] w-full justify-between gap-3 rounded-[20px] px-5 py-4 text-left whitespace-normal max-[720px]:min-h-[88px] max-[720px]:px-4 max-[720px]:py-4"
      aria-label="Launch perpetuals"
      aria-describedby="creator-path-description"
      onClick={onClick}
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-current/10"><Rocket size={21} aria-hidden="true" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] leading-[1.5] font-semibold max-[370px]:text-sm">Launch perpetuals</span>
        <span id="creator-path-description" className="mt-1 block text-sm leading-[1.5] font-normal text-primary-foreground/80">Launch a branded perpetual DEX or integrate perpetual trading through our API.</span>
      </span>
      <ArrowRight size={18} aria-hidden="true" />
    </Button>
  );
}
