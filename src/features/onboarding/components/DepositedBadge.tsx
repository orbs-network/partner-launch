import { Check } from "lucide-react";

export function DepositedBadge({ label = "Deposited" }: { label?: string }) {
  return (
    <span role="status" className="ml-auto inline-flex items-center gap-1 rounded-[10px] bg-accent px-3 py-1.5 text-[13px] leading-4 font-medium text-accent-foreground">
      <Check size={14} className="shrink-0" aria-hidden="true" />
      {label}
    </span>
  );
}
