import type { ReactNode } from "react";
import { Info, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function WorkspaceBanner({ children, icon: Icon = Info, action, warning = false }: {
  children: ReactNode; icon?: LucideIcon; action?: ReactNode; warning?: boolean;
}) {
  return <div className={cn("mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-4",
    action ? "py-1.5" : "py-3",
    warning ? "bg-(--warning-bg) text-(--warning-text)" : "bg-(--primary-soft) text-(--secondary-text)")}>
    <div role="status" className="flex min-w-0 flex-[1_1_16rem] items-start gap-2.5 text-sm leading-relaxed">
      <Icon size={17} aria-hidden="true" className={cn("mt-0.5 shrink-0", !warning && "text-(--link)")} />
      <span className="min-w-0">{children}</span>
    </div>
    {action}
  </div>;
}
