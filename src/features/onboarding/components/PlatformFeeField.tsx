import { useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldHelp } from "@/components/FieldHelp";
import { PERPS_PLATFORM_FEE_HELP } from "../platform-fee-help";
import { formatBuilderFeePercent, parseBuilderFeePercent, validateBuilderFee } from "../builder-fee";

export function PlatformFeeField({ fee, onChange, error: feeError, disabled, onRestoreDefault }: {
  fee: number | null | undefined; onChange: (fee: number | null) => void; error?: string; disabled: boolean; onRestoreDefault?: () => void;
}) {
  const [feeInput, setFeeInput] = useState(() => formatBuilderFeePercent(fee));
  const showFeeExample = !!fee && !validateBuilderFee(fee);
  function chooseFee(value: number) {
    onChange(value);
    setFeeInput(formatBuilderFeePercent(value));
  }
  return (
    <section className="rounded-3xl border border-(--edge) bg-(--control-bg) p-5 max-[480px]:p-4" aria-labelledby="builder-fee-label">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1"><Label id="builder-fee-label" htmlFor="builder-fee-percent" className="text-sm font-medium">Platform fee</Label><FieldHelp label="Platform fee">{PERPS_PLATFORM_FEE_HELP}</FieldHelp></div>
        </div>
        <div className="relative w-[124px] shrink-0">
          <Input id="builder-fee-percent" name="builderFeePercent" inputMode="decimal" type="text" autoComplete="off" aria-label="Platform fee percentage" value={feeInput} maxLength={8} disabled={disabled} aria-invalid={!!feeError} aria-describedby={[showFeeExample && "builder-fee-hint", feeError && "builder-fee-error"].filter(Boolean).join(" ") || undefined} className="h-14 bg-(--surface) pl-3 pr-8 text-right text-[22px] font-semibold tracking-tight tabular-nums" onChange={event => { setFeeInput(event.target.value); onChange(parseBuilderFeePercent(event.target.value)); }} onBlur={() => { if (!validateBuilderFee(fee)) setFeeInput(formatBuilderFeePercent(fee)); }} />
          <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-(--muted)" aria-hidden="true">%</span>
        </div>
      </div>
      <Label htmlFor="builder-fee-slider" className="sr-only">Platform fee slider</Label>
      <input id="builder-fee-slider" type="range" min={0} max={100} step={1} value={fee ?? 0} disabled={disabled} aria-valuetext={validateBuilderFee(fee) ? "Choose a valid platform fee" : `${formatBuilderFeePercent(fee)} percent platform fee`} className="fee-share-slider mt-2 block h-11 w-full cursor-pointer disabled:cursor-not-allowed disabled:opacity-50" style={{ "--slider-progress": `${fee ?? 0}%` } as CSSProperties} onChange={event => chooseFee(Number(event.target.value))} onKeyDown={event => { if (event.key === "Home" || event.key === "End") { event.preventDefault(); chooseFee(event.key === "Home" ? 0 : 100); } }} />
      <div className="flex justify-between text-[11px] text-(--muted)" aria-hidden="true"><span>0%</span><span>0.1%</span></div>
      <FieldError id="builder-fee-error" message={feeError} />
      {onRestoreDefault && <Button type="button" variant="ghost" className="mt-2" disabled={disabled} onClick={() => { onRestoreDefault(); setFeeInput(formatBuilderFeePercent(0)); }}>Use default fee</Button>}
      {showFeeExample && <p id="builder-fee-hint" className="mt-2 text-xs leading-relaxed text-(--muted)">{`That’s $${(fee! / 10).toFixed(2)} for every $10,000 traded, on top of the protocol fee, after activation.`}</p>}
    </section>
  );
}
