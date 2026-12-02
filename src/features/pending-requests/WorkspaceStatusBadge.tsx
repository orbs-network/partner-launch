import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";

export type WorkspaceStatus = "checking" | "pending" | "changes-pending" | "approved" | "ready" | "error";

export function WorkspaceStatusBadge({ status }: { status: WorkspaceStatus }) {
  const Icon = status === "ready" || status === "approved" ? CircleCheck : status === "error" ? CircleAlert : LoaderCircle;
  const label = status === "changes-pending" ? "Changes pending" : status === "ready" ? "Active" : status === "approved" ? "Approved" : status === "error" ? "Status unavailable" : status === "checking" ? "Checking status" : "Approval pending";
  return <span role="status" aria-label={status === "approved" ? "Approved; trading activation is not confirmed" : undefined} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-(--primary-soft) px-3 py-1 text-xs font-medium tracking-normal text-(--link)"><Icon size={14} className={status === "checking" || status === "pending" || status === "changes-pending" ? "shrink-0 animate-spin motion-reduce:animate-none" : "shrink-0"} aria-hidden="true" />{label}</span>;
}
