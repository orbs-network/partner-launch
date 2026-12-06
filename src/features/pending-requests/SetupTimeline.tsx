import { CircleAlert, Check, LoaderCircle } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { PartnerActivationStatus } from "../onboarding/registry-status";
import type { PendingRequest } from "./request-record";
import type { WorkspaceStatus } from "./WorkspaceStatusBadge";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

/** What still stands between an approved setup and live trading. */
function liveDetail(request: PendingRequest, status: WorkspaceStatus) {
  if (status === "ready") return request.kind === "perps" ? "Trading enabled" : "Configuration found";
  if (status === "error") return "Status unavailable";
  if (request.kind === "spot") return status === "approved" ? "Being configured" : "After approval";
  if (request.integrationMode === "api") return "Waiting for network";
  return request.appUrl ? "Website origin pending" : "Add your website URL";
}

/** Only Spot goes through team review between submission and activation. */
export function SetupTimeline({ request, status, registration }: { request: PendingRequest; status: WorkspaceStatus | null; registration?: PartnerActivationStatus }) {
  const checking = status === null || status === "checking";
  const live = status === "ready";
  const approved = request.status === "approved";
  const reviewHint = request.kind === "spot" && request.notification === "telegram" ? "Up to 48 hours" : "In review";
  const showRegistration = request.kind === "perps" && !!request.affiliateId;
  const registered = registration === "registered" || registration === "active" || registration === "access-unavailable";
  const registrationDetail = registered ? "Registered" : registration === "pending" ? "Registration pending" : "Status unavailable";
  const steps = [
    { label: "Submitted", done: true, detail: dateFormat.format(new Date(request.savedAt)) },
    ...(request.kind === "spot" ? [{ label: "Approved", done: approved, detail: approved ? "By the Orbs team" : status === "changes-pending" ? "Changes in review" : reviewHint }] : []),
    ...(showRegistration ? [{ label: "DEX ID", done: registered, detail: registrationDetail }] : []),
    { label: request.kind === "perps" ? "Trading live" : "Live", done: live, detail: showRegistration && registration === "pending" ? "After registration" : liveDetail(request, status ?? "checking") },
  ];
  const current = checking ? -1 : steps.findIndex(step => !step.done);
  return (
    <ol className={cn("m-0 grid list-none rounded-2xl border border-(--edge) bg-(--surface) p-0 px-5 py-4 max-sm:px-3.5", steps.length === 3 ? "grid-cols-3" : "grid-cols-2")} aria-label="Workspace progress" aria-busy={checking || undefined}>
      {steps.map((step, index) => {
        const isCurrent = index === current;
        const failed = status === "error" && (showRegistration ? isCurrent : index === steps.length - 1);
        const last = index === steps.length - 1;
        return (
          <li key={step.label} aria-current={isCurrent ? "step" : undefined} className="min-w-0">
            <div className="flex items-center" aria-hidden="true">
              <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold max-sm:size-6",
                step.done ? "bg-(--link) text-(--surface)"
                  : failed ? "bg-(--warning-bg) text-(--warning-text) ring-1 ring-(--warning-text)/40"
                  : isCurrent ? "bg-(--primary-soft) text-(--link) ring-1 ring-(--link)/50 ring-offset-3 ring-offset-(--surface)"
                  : "bg-(--soft) text-(--muted)")}>
                {step.done ? <Check size={15} strokeWidth={3} />
                  : failed ? <CircleAlert size={15} />
                  : isCurrent ? <LoaderCircle size={15} className="animate-spin motion-reduce:animate-none" />
                  : index + 1}
              </span>
              {!last ? <span className={cn("mx-3 h-0.5 flex-1 rounded-full max-sm:mx-2",
                step.done && steps[index + 1].done ? "bg-(--link)"
                  : step.done ? "bg-linear-to-r from-(--link) to-(--edge)"
                  : "bg-(--edge)")} /> : null}
            </div>
            <div className="mt-3 pr-3 max-sm:mt-2.5 max-sm:pr-1.5">
              <span className={cn("block text-sm font-semibold max-sm:text-[13px]", step.done || isCurrent ? "text-(--text)" : "text-(--muted)")}>
                {step.label}
                <span className="sr-only">{step.done ? " (done)" : isCurrent ? " (current)" : " (upcoming)"}</span>
              </span>
              {checking && !step.done ? <Skeleton className="mt-1.5 h-3 w-20 max-w-full" aria-hidden="true" />
                : <span className={cn("mt-0.5 block text-[13px] leading-snug max-sm:text-xs", failed ? "text-(--warning-text)" : isCurrent ? "font-medium text-(--link)" : "text-(--muted)")}>{step.detail}</span>}
            </div>
          </li>
        );
      })}
      {checking ? <li className="sr-only" role="status">Checking setup status</li> : null}
    </ol>
  );
}
