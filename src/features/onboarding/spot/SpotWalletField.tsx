import { SPOT_PLATFORM_FEE_HELP, platformFeeHint } from "../platform-fee-help";
import type { CSSProperties } from "react";
import { formatSpotFeePercent, parseSpotFeePercent } from "./spot-fee";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldHelp } from "@/components/FieldHelp";

export function SpotWalletField({ value, error, onChange, disabled }: {
  value: string;
  disabled: boolean;
  error?: string;
  onChange: (value: string) => void;
}) {
  const fee = parseSpotFeePercent(value);
  const hint = platformFeeHint(fee, "spot");
  return (
    <section className="rounded-3xl border border-(--edge) bg-(--control-bg) p-5 max-[480px]:p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1"><Label htmlFor="spot-fee" className="text-sm font-medium">Platform fee</Label><FieldHelp label="Platform fee">{SPOT_PLATFORM_FEE_HELP}</FieldHelp></div>
        <div className="relative w-[124px] shrink-0"><Input disabled={disabled} id="spot-fee" name="tradingFeePercent" type="text" inputMode="decimal" autoComplete="off" maxLength={20} value={value} aria-invalid={!!error} aria-describedby={[hint && "spot-fee-hint", error && "spot-fee-error"].filter(Boolean).join(" ") || undefined} className="h-14 bg-(--surface) pl-3 pr-8 text-right text-[22px] font-semibold tabular-nums" onChange={event => onChange(event.target.value)} /><span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-(--muted)" aria-hidden="true">%</span></div>
      </div>
      <Label htmlFor="spot-fee-slider" className="sr-only">Platform fee slider</Label>
      <input disabled={disabled} id="spot-fee-slider" type="range" min={0} max={1000} step={1} value={fee ?? 0} aria-describedby={hint ? "spot-fee-hint" : undefined} aria-valuetext={fee === null ? "Choose a valid platform fee" : `${formatSpotFeePercent(fee)} percent`} className="fee-share-slider mt-2 block h-11 w-full cursor-pointer disabled:opacity-50" style={{ "--slider-progress": `${(fee ?? 0) / 10}%` } as CSSProperties} onChange={event => onChange(formatSpotFeePercent(Number(event.target.value)))} />
      <div className="flex justify-between text-xs text-(--muted)" aria-hidden="true"><span>0%</span><span>1%</span></div>
      <FieldError id="spot-fee-error" message={error} />
      {hint && <p id="spot-fee-hint" className="mt-2 text-[13px] leading-relaxed text-(--muted)">{hint}</p>}
    </section>
  );
}
