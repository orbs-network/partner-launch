import { PlatformFeeField } from "../components/PlatformFeeField";
import { RevenueWalletField } from "../components/RevenueWalletField";
import { DEFAULT_BUILDER_FEE_TENTHS_BPS, validateBuilderFee } from "../builder-fee";
import { DEFAULT_FEE_CAP_BPS, validateFeeCapBps, validateRevenueWallet } from "../revenue-settings";
import { useOnboardingStore } from "../store";

export function RevenueStep({ error = "", disabled = false, onBusyChange }: {
  error?: string; disabled?: boolean; onBusyChange?: (busy: boolean) => void;
}) {
  const draft = useOnboardingStore();
  const fee = draft.builderFeeTenthsBps;
  const reset = !!error && fee === undefined && !!validateFeeCapBps(draft.feeCapBps);
  function restoreDefault() {
    draft.setFeeCapBps(DEFAULT_FEE_CAP_BPS);
    draft.setBuilderFeeTenthsBps(DEFAULT_BUILDER_FEE_TENTHS_BPS);
  }
  return <div className="grid gap-6">
    <RevenueWalletField value={draft.revenueWallet} onChange={draft.setRevenueWallet} disabled={disabled}
      error={error ? validateRevenueWallet(draft.revenueWallet) : undefined} onBusyChange={onBusyChange} />
    <PlatformFeeField fee={fee} onChange={draft.setBuilderFeeTenthsBps} disabled={disabled} onRestoreDefault={reset ? restoreDefault : undefined}
      error={error ? reset ? "Restore the default trading fee to continue." : validateBuilderFee(fee) : undefined} />
  </div>;
}
