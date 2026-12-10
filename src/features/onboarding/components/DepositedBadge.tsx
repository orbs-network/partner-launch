import { Check } from "lucide-react";

export function DepositedBadge({ label = "Deposited" }: { label?: string }) {
  return (
    <span role="status" className="flex min-h-[50px] items-center justify-center gap-2 rounded-xl bg-(--disabled-bg) text-sm font-semibold text-(--friendly-mint)">
      <Check size={14} className="shrink-0" aria-hidden="true" />
      {label}
    </span>
  );
}
