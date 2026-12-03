import type { ReactNode } from "react";
import { validateContact } from "@/lib/contact";
import { validateDexUrl, withUrlScheme } from "@/lib/dex-url";
import { selectablePerpsChains } from "@/config/chains";
import { useOnboardingStore } from "./store";
import { validateDexName } from "./dex-identity";
import { validateRevenueWallet } from "./revenue-settings";
import { validateBuilderFee } from "./builder-fee";
import { SetupSummary, type SummaryField } from "./components/SetupSummary";
import { ReviewFieldDialog } from "./components/ReviewFieldDialog";
import { ContactField, DexNameField } from "./components/DexIdentityFields";
import { NetworkField } from "./steps/ChainStep";
import { DexUrlField } from "./steps/AppUrlStep";
import { RevenueWalletField } from "./components/RevenueWalletField";
import { PlatformFeeField } from "./components/PlatformFeeField";

export function ReviewSummary({ disabled, affiliateRow, onBusyChange }: {
  disabled: boolean;
  affiliateRow?: ReactNode;
  onBusyChange: (busy: boolean) => void;
}) {
  const draft = useOnboardingStore();
  function edit(field: SummaryField) {
    const props = { disabled, label: field };
    switch (field) {
      case "DEX name":
        return <ReviewFieldDialog {...props} value={draft.displayName} validate={validateDexName} onSave={draft.setDexName}>
          {(value, onChange, error) => <DexNameField {...{ value, onChange, error, disabled }} />}
        </ReviewFieldDialog>;
      case "contact":
        return <ReviewFieldDialog {...props} value={draft.contact ?? ""} validate={validateContact} onSave={draft.setContact}>
          {(value, onChange, error) => <ContactField {...{ value, onChange, error, disabled }} />}
        </ReviewFieldDialog>;
      case "DEX URL":
        return <ReviewFieldDialog {...props} value={draft.appUrl ?? ""} validate={value => validateDexUrl(withUrlScheme(value))} onSave={value => draft.setAppUrl(withUrlScheme(value))}>
          {(url, onChange, error) => <DexUrlField {...{ url, onChange, error, disabled }} />}
        </ReviewFieldDialog>;
      case "network":
        return <ReviewFieldDialog {...props} value={draft.chainIds} onSave={draft.setChainIds}
          validate={ids => ids.length === 1 && selectablePerpsChains.some(chain => chain.id === ids[0]) ? undefined : "Choose a network."}>
          {(selected, change, error) => <NetworkField {...{ selected, error, disabled }} onSelect={id => change([id])} />}
        </ReviewFieldDialog>;
      case "platform fee":
        return <ReviewFieldDialog {...props} value={draft.builderFeeTenthsBps ?? null} validate={validateBuilderFee} onSave={draft.setBuilderFeeTenthsBps}>
          {(fee, onChange, error) => <PlatformFeeField {...{ fee, onChange, error, disabled }} />}
        </ReviewFieldDialog>;
      case "revenue wallet":
        return <ReviewFieldDialog {...props} value={draft.revenueWallet} validate={validateRevenueWallet} onSave={draft.setRevenueWallet}>
          {(value, onChange, error) => <RevenueWalletField {...{ value, onChange, error, disabled, onBusyChange }} />}
        </ReviewFieldDialog>;
    }
  }
  return <SetupSummary draft={draft} affiliateRow={affiliateRow} renderEdit={edit} />;
}
