import { mockMode } from "@/features/onboarding/mock/mode";
import { WORKSPACE_REVIEW_MESSAGE } from "../../workspace-review-message";
import type { OnboardingDraft } from "../../state/types";
import type { SavedSetupRequestReceipt } from "../../setup-request-receipt";
import { LoaderCircle } from "lucide-react";
import { ActivationStatusCard } from "../ActivationStatusCard";
import { TradingActivationStatus } from "../TradingActivationStatus";
import { DepositReceipt } from "../funding/DepositReceipt";

export function ActivationChecklist({ draft, receipt }: { draft: OnboardingDraft; receipt?: SavedSetupRequestReceipt }) {
  const pending = Object.values(draft.fundingByChain ?? {}).flatMap(item => item.deposit?.status === "pending" ? [item.deposit] : []);
  if (!mockMode && !receipt && !pending.length) return null;
  return (
    <div className="mt-5">
      {receipt?.reviewOnly ? (
        <ActivationStatusCard title={<><LoaderCircle size={18} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />Trading activation pending</>}
          announcement="Trading activation pending">
          {WORKSPACE_REVIEW_MESSAGE}
        </ActivationStatusCard>
      ) : (receipt || mockMode) && <TradingActivationStatus showPendingOnLoad key={receipt?.partnerId ?? draft.partnerName} receipt={receipt} chainIds={draft.chainIds} appUrl={draft.appUrl} integrationMode={draft.integrationMode} titleId="activation-title" descriptionId="activation-description" />}
      {pending.map(deposit => <DepositReceipt key={`${deposit.chainId}:${deposit.hash}`} deposit={deposit} />)}
    </div>
  );
}
