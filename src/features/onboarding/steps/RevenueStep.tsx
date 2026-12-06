import { PlatformFeeField } from "../components/PlatformFeeField";
import { useAccount } from "wagmi";
import { WalletButton } from "@/components/WalletButton";
import { DEFAULT_BUILDER_FEE_TENTHS_BPS, validateBuilderFee } from "../builder-fee";
import { DEFAULT_FEE_CAP_BPS, validateFeeCapBps } from "../revenue-settings";
import { useOnboardingStore } from "../store";

export function RevenueStep({ error = "", disabled = false }: {
  error?: string; disabled?: boolean;
}) {
  const { status } = useAccount();
  const draft = useOnboardingStore();
  const fee = draft.builderFeeTenthsBps;
  const reset = !!error && fee === undefined && !!validateFeeCapBps(draft.feeCapBps);
  function restoreDefault() {
    draft.setFeeCapBps(DEFAULT_FEE_CAP_BPS);
    draft.setBuilderFeeTenthsBps(DEFAULT_BUILDER_FEE_TENTHS_BPS);
  }
  return <div className="grid gap-6">
    {status === "disconnected" && <fieldset disabled={disabled}><WalletButton /></fieldset>}
    <PlatformFeeField fee={fee} onChange={draft.setBuilderFeeTenthsBps} disabled={disabled} onRestoreDefault={reset ? restoreDefault : undefined}
      error={error ? reset ? "Restore the default trading fee to continue." : validateBuilderFee(fee) : undefined} />
  </div>;
}
