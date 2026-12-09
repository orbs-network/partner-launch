import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";

export type WorkspaceStatus = "checking" | "pending" | "review-pending" | "changes-pending" | "approved" | "ready" | "error";

export function WorkspaceStatusBadge({ status, label: customLabel }: { status: WorkspaceStatus; label?: string }) {
  if (status === "checking") return <div role="status" aria-label="Checking activation status"><Skeleton className="h-6 w-24 rounded-full" /></div>;
  const Icon = status === "ready" || status === "approved" ? CircleCheck : status === "error" ? CircleAlert : LoaderCircle;
  const label = status === "review-pending" ? "Approval pending" : status === "changes-pending" ? "Changes pending" : status === "ready" ? "Active" : status === "approved" ? "Approved" : status === "error" ? "Status unavailable" : "Pending";
  return <span role="status" aria-label={status === "approved" ? "Approved; trading activation is not confirmed" : undefined} className={cn(
    "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[13px] font-medium tracking-normal",
    status === "error" ? "bg-(--warning-bg) text-(--warning-text)" : "bg-(--primary-soft) text-(--link)",
  )}><Icon size={14} className={status === "pending" || status === "review-pending" || status === "changes-pending" ? "shrink-0 animate-spin motion-reduce:animate-none" : "shrink-0"} aria-hidden="true" />{customLabel ?? label}</span>;
}
