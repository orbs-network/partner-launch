import { validateContact } from "@/lib/contact";
import { ContactField, DexNameField } from "../components/DexIdentityFields";
import { ReviewFieldDialog } from "../components/ReviewFieldDialog";
import { validateDexName } from "../dex-identity";
import { parseSpotFeePercent, validateSpotFeePercent } from "./spot-fee";
import { SpotSummary } from "./SpotSummary";
import { SpotWalletField } from "./SpotWalletField";
import { spotDraftPartnerId, type SpotDraft, type SpotEditableField } from "./spot-setup";

export function SpotReviewSummary({ draft, disabled, update, paymentStarted }: {
  draft: SpotDraft;
  disabled: boolean;
  paymentStarted: boolean;
  update: (field: SpotEditableField, value: string) => void;
}) {
  function edit(field: SpotEditableField) {
    const props = { disabled, value: draft[field], onSave: (value: string) => update(field, value) };
    switch (field) {
      case "appName":
        if (paymentStarted) return null;
        return <ReviewFieldDialog {...props} label="DEX name" validate={validateDexName}>
          {(value, onChange, error) => <DexNameField {...{ value, onChange, error, disabled }} />}
        </ReviewFieldDialog>;
      case "contact":
        return <ReviewFieldDialog {...props} label="contact" validate={validateContact}>
          {(value, onChange, error) => <ContactField {...{ value, onChange, error, disabled }} />}
        </ReviewFieldDialog>;
      case "tradingFeePercent":
        return <ReviewFieldDialog {...props} label="platform fee" validate={validateSpotFeePercent}>
          {(value, onChange, error) => <SpotWalletField {...{ value, onChange, error, disabled }} />}
        </ReviewFieldDialog>;
    }
  }
  return <SpotSummary {...draft} integrationMode={draft.integrationMode ?? undefined}
    partnerId={draft.partnerId || draft.localTestPartnerId ? spotDraftPartnerId(draft) : undefined}
    tradingFeeTenthsBps={parseSpotFeePercent(draft.tradingFeePercent) ?? 0} renderEdit={edit} />;
}
