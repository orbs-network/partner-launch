import { perpsPromptIdentity } from "./hooks/useIntegrationPrompt";
import { DexUrlField } from "./steps/AppUrlStep";
import { validateDexUrl, withUrlScheme } from "@/lib/dex-url";
import { validateContact } from "@/lib/contact";
import { selectablePerpsChains } from "@/config/chains";
import { useOnboardingStore } from "./store";
import { validateDexName } from "./dex-identity";
import { validateBuilderFee } from "./builder-fee";
import { SetupSummary, type SummaryField } from "./components/SetupSummary";
import { ReviewFieldDialog } from "./components/ReviewFieldDialog";
import { ContactField, DexNameField } from "./components/DexIdentityFields";
import { NetworkField } from "./steps/ChainStep";
import { PlatformFeeField } from "./components/PlatformFeeField";

export function ReviewSummary({ disabled }: {
  disabled: boolean;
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
    }
  }
  const { id, idLabel } = perpsPromptIdentity(draft);
  return <SetupSummary draft={draft} dexId={id} dexIdLabel={idLabel} renderEdit={edit} />;
}
