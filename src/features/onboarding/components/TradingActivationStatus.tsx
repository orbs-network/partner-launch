import { WORKSPACE_REVIEW_MESSAGE } from "../workspace-review-message";
import { useId } from "react";
import { CircleAlert, CircleCheck, LoaderCircle, RefreshCw } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import type { PartnerActivationStatus } from "../registry-status";
import { Button } from "@/components/ui/button";
import { useSetupRequestStatus } from "../hooks/useSetupRequestStatus";
import type { SavedSetupRequestReceipt } from "../setup-request-receipt";
import { ActivationStatusCard } from "./ActivationStatusCard";

function activationDescription(status: PartnerActivationStatus | undefined, api: boolean, website?: string) {
  switch (status) {
    case "active": return null;
    case "access-unavailable": return "Your Dex ID is registered. Trading availability could not be checked.";
    case "pending": return WORKSPACE_REVIEW_MESSAGE;
    case "registered":
      if (api) return "Your Dex ID is registered. Waiting for the selected network to become available.";
      return website ? "Your Dex ID is registered. Waiting for the Perps server to allow your website origin."
        : "Your Dex ID is registered. Add your website URL in My workspaces to enable trading.";
    default: return "Trading availability has yet to be confirmed for this workspace.";
  }
}

export function TradingActivationStatus({ receipt, chainIds, appUrl, integrationMode, titleId, descriptionId, showPendingOnLoad = false }: {
  receipt?: SavedSetupRequestReceipt;
  chainIds: number[];
  appUrl?: string;
  integrationMode?: "ui" | "api" | null;
  titleId?: string;
  descriptionId?: string;
  showPendingOnLoad?: boolean;
}) {
  const { status, refresh, isRefreshing } = useSetupRequestStatus(receipt, chainIds, appUrl, integrationMode);
  const generatedDescriptionId = useId();
  const statusDescriptionId = descriptionId ?? generatedDescriptionId;
  if (status.isPending && !showPendingOnLoad) return <div role="status" aria-label="Checking trading activation"><Skeleton className="h-20 rounded-2xl" /></div>;
  const activation = status.isPending ? "pending" : status.data;
  const description = status.isError ? "We couldn’t check your workspace status. Try again." : activationDescription(activation, integrationMode === "api", appUrl);
  const pending = activation !== "active" || status.isError;
  const unavailable = status.isError || activation === "access-unavailable";
  const registrationPending = activation === "pending";
  const label = unavailable ? "Activation status unavailable" : activation === "active" ? "Active" : registrationPending ? "Dex ID registration pending" : "Trading activation pending";
  const StatusIcon = unavailable ? CircleAlert : activation === "active" ? CircleCheck : LoaderCircle;

  return (
    <ActivationStatusCard
      titleId={titleId}
      descriptionId={statusDescriptionId}
      announcement={status.isRefetching ? "Refreshing trading activation status…" : label}
      title={<>
          <StatusIcon size={18} className={`shrink-0${pending && !unavailable ? " animate-spin motion-reduce:animate-none" : ""}`} aria-hidden="true" />
          <span id={pending ? undefined : statusDescriptionId}>{label}</span>
      </>}
      action={<Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 text-(--link) disabled:text-(--link) max-[720px]:size-11"
          aria-label="Refresh trading activation status"
          title="Refresh status"
          aria-busy={isRefreshing}
          disabled={isRefreshing}
          onClick={refresh}
        >
          <RefreshCw size={18} className={isRefreshing ? "animate-spin motion-reduce:animate-none" : undefined} aria-hidden="true" />
        </Button>}
    >
      {description}
    </ActivationStatusCard>
  );
}
