import { useAccount } from "wagmi";
import { useOnboardingStore } from "../store";
import { usePerpsAccountBalance } from "../hooks/usePerpsAccountBalance";
import { ReviewSummary } from "../ReviewSummary";
import { TermsStep } from "./TermsStep";

export function ReviewStep({ error, onEdit, disabled, onBack, onContinue }: {
  error?: string; onEdit: (step: number, field?: string) => void; disabled: boolean;
  onBack?: () => void; onContinue: () => void;
}) {
  const chainIds = useOnboardingStore(state => state.chainIds);
  const { isConnected } = useAccount();
  const balance = usePerpsAccountBalance(chainIds.length === 1 ? chainIds[0] : undefined);
  const checking = isConnected && balance.isFetching;
  const unavailable = isConnected && balance.isError && !balance.isFetching;
  return <><ReviewSummary onEdit={onEdit} disabled={disabled} />{unavailable ? <p role="alert" className="mt-4 text-sm text-(--warning-text)">Couldn’t check your Perps balance. <button type="button" className="min-h-11 text-(--link) underline" onClick={() => void balance.refetch()}>Try again</button></p> : null}<TermsStep error={error} disabled={disabled} actionDisabled={unavailable} actionLoading={checking} actionLabel={!isConnected ? "Connect wallet & continue" : "Next"} onBack={onBack} onFinish={onContinue} /></>;
}
