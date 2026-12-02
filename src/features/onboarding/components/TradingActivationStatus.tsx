import { useId } from "react";
import { CircleAlert, CircleCheck, LoaderCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSetupRequestStatus } from "../hooks/useSetupRequestStatus";
import type { SavedSetupRequestReceipt } from "../setup-request-receipt";
import { ActivationStatusCard } from "./ActivationStatusCard";

export function TradingActivationStatus({ receipt, chainIds, appUrl, integrationMode, titleId, descriptionId, pendingDescription }: {
  receipt: SavedSetupRequestReceipt;
  chainIds: number[];
  appUrl?: string;
  integrationMode?: "ui" | "api" | null;
  titleId?: string;
  descriptionId?: string;
  pendingDescription?: string;
}) {
  const { status, refresh, isRefreshing } = useSetupRequestStatus(receipt, chainIds, appUrl, integrationMode);
  const generatedDescriptionId = useId();
  const statusDescriptionId = descriptionId ?? generatedDescriptionId;
  const pending = status.data !== "active";
  const label = status.isError ? "Activation status unavailable" : status.data === "active" ? "Active" : status.data === "approved" ? "Approved" : "Pending";
  const StatusIcon = status.isError ? CircleAlert : status.data === "active" || status.data === "approved" ? CircleCheck : LoaderCircle;

  return (
    <ActivationStatusCard
      titleId={titleId}
      descriptionId={statusDescriptionId}
      announcement={isRefreshing ? "Refreshing trading activation status…" : label}
      title={<>
          <StatusIcon size={18} className={`shrink-0${pending && status.data !== "approved" && !status.isError ? " animate-spin motion-reduce:animate-none" : ""}`} aria-hidden="true" />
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
      {pending ? status.isError ? "We couldn’t check your workspace status. Try again." : status.data === "approved" ? integrationMode === "api" ? "Your affiliate ID is registered. Waiting for the selected network to become available." : "Your affiliate ID is registered. Your website origin must be allowed before the workspace is active." : pendingDescription ?? "The dPERPS team will review your setup before activating trading." : null}
    </ActivationStatusCard>
  );
}
