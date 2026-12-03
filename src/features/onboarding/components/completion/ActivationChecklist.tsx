import type { OnboardingDraft } from "../../state/types";
import type { SavedSetupRequestReceipt } from "../../setup-request-receipt";
import { TradingActivationStatus } from "../TradingActivationStatus";
import { DepositReceipt } from "../funding/DepositReceipt";

export function ActivationChecklist({ draft, receipt }: { draft: OnboardingDraft; receipt?: SavedSetupRequestReceipt }) {
  const pending = Object.values(draft.fundingByChain ?? {}).flatMap(item => item.deposit?.status === "pending" ? [item.deposit] : []);
  if (!receipt && !pending.length) return null;
  return (
    <div className="mt-5">
      {receipt && <TradingActivationStatus key={receipt.partnerId} receipt={receipt} chainIds={draft.chainIds} appUrl={draft.appUrl} integrationMode={draft.integrationMode} titleId="activation-title" descriptionId="activation-description" />}
      {pending.map(deposit => <DepositReceipt key={`${deposit.chainId}:${deposit.hash}`} deposit={deposit} />)}
    </div>
  );
}
