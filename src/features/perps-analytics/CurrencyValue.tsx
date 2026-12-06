import { Tooltip } from "radix-ui";

const exact = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 });

export function CurrencyValue({ amount, interactive = true }: { amount: number | null | undefined; interactive?: boolean }) {
  if (amount == null) return <span aria-label="Unavailable">—</span>;
  const full = exact.format(amount);
  if (Math.abs(amount) < 1000) return <>{full}</>;
  if (!interactive) return <span title={full}>{compact.format(amount)}</span>;
  return <Tooltip.Provider delayDuration={150}>
    <Tooltip.Root>
      <Tooltip.Trigger asChild><span tabIndex={0} aria-label={full} className="cursor-default rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--focus-ring)">{compact.format(amount)}</span></Tooltip.Trigger>
      <Tooltip.Portal><Tooltip.Content side="top" sideOffset={6} className="z-50 rounded-lg border border-(--edge) bg-(--surface) px-3 py-2 text-[13px] font-medium text-(--text) shadow-[0_8px_24px_var(--dialog-shadow)]">{full}</Tooltip.Content></Tooltip.Portal>
    </Tooltip.Root>
  </Tooltip.Provider>;
}
