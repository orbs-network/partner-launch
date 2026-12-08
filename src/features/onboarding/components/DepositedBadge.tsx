import { CircleCheck } from "lucide-react";

export function DepositedBadge() {
  return (
    <p role="status" className="ml-auto flex items-center gap-1.5 rounded-full bg-(--friendly-mint-bg) px-3 py-1.5 text-[13px] font-medium text-(--friendly-mint)">
      <CircleCheck size={20} className="shrink-0" aria-hidden="true" />
      Deposited
    </p>
  );
}
