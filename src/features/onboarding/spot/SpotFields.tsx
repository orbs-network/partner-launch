import { parseSpotFeePercent } from "./spot-fee";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { spotDraftPartnerId } from "./spot-setup";
import { MAX_CONTACT_LENGTH, validateContact } from "@/lib/contact";
import type { SpotDraft, SpotEditableField } from "./spot-setup";
import { SpotReviewSummary } from "./SpotReviewSummary";
import { IntegrationChoice } from "../components/IntegrationChoice";
import { InlineSpotPrompt } from "./InlineSpotPrompt";
import { SpotWalletField } from "./SpotWalletField";
import { SpotNetworksDialog } from "./SpotNetworksDialog";
import { Globe } from "lucide-react";
import { spotSupportedChains } from "@/config/spot-chains";
import { contactFieldCopy, dexNameFieldCopy } from "../dex-name-copy";

export function SpotFields({ draft, error, update, selectIntegration, acceptPolicy, disabled, paymentStarted }: {
  draft: SpotDraft;
  error?: string;
  update: (field: SpotEditableField, value: string) => void;
  selectIntegration: (mode: "ui" | "existing") => void;
  acceptPolicy: (value: boolean) => void;
  disabled: boolean;
  paymentStarted: boolean;
}) {
  if (draft.step === "integration") return <>
    <IntegrationChoice product="Spot" selected={draft.integrationMode} onSelect={selectIntegration} error={error} disabled={false} />
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
      <Globe size={20} className="shrink-0 text-(--link)" aria-hidden="true" />
      <div className="min-w-[180px] flex-1"><p className="text-sm font-semibold">{spotSupportedChains.length} supported networks</p><p className="mt-1 text-sm text-(--secondary-text)">All supported networks are included automatically.</p></div>
      <SpotNetworksDialog label="View networks" />
    </div>
  </>;
  if (draft.step === "build") return <InlineSpotPrompt compact setup={{ appName: draft.appName, partnerId: spotDraftPartnerId(draft), provisionalPartnerId: true, dexUrl: draft.dexUrl, feesWallet: draft.feesWallet, tradingFeeTenthsBps: parseSpotFeePercent(draft.tradingFeePercent) ?? undefined, integrationMode: draft.integrationMode ?? "ui" }} />;
  if (draft.step === "deposit") return null;
  if (draft.step === "review") return (
    <>
      <SpotReviewSummary paymentStarted={paymentStarted} draft={draft} update={update} disabled={disabled} />
      <Label htmlFor="spot-review" className={`mt-5 flex cursor-pointer items-start gap-3 rounded-[14px] border bg-(--control-bg) px-4 py-3.5 text-[13px] leading-[1.75] font-normal text-(--secondary-text) ${error ? "border-(--status-danger)" : "border-(--edge)"}`}>
        <Checkbox id="spot-review" name="policyAccepted" className="mt-[3px] size-[18px] shrink-0" checked={draft.policyAccepted} onCheckedChange={(value) => acceptPolicy(value === true)} aria-invalid={!!error} aria-describedby={error ? "spot-error" : undefined} />
        <span>I agree to the <a className="text-(--link) underline underline-offset-3" href="https://perps.orbs.network/terms" target="_blank" rel="noreferrer">Terms of Use</a> and have read and accept the <a className="text-(--link) underline underline-offset-3" href="https://perps.orbs.network/privacy" target="_blank" rel="noreferrer">Privacy Policy</a>.</span>
      </Label>
      <FieldError id="spot-error" message={error} />
    </>
  );
  if (draft.step === "wallet") return <SpotWalletField value={draft.tradingFeePercent} error={error} disabled={disabled} onChange={value => update("tradingFeePercent", value)} />;
  // The DEX name step holds two fields; after an attempt, show each field's own error.
  const contactError = error ? validateContact(draft.contact) : undefined;
  const nameError = error && error !== contactError ? error : undefined;
  return (
    <>
      <div className="mb-2.5 flex items-center gap-1"><Label htmlFor="spot-app" className="text-sm font-medium text-(--secondary-text)">DEX name</Label></div>
      <Input disabled={paymentStarted} id="spot-app" name="appName" enterKeyHint="next" autoComplete="off" autoCapitalize="words" autoCorrect="off" spellCheck={false} placeholder={dexNameFieldCopy.placeholder} maxLength={80} value={draft.appName} onChange={(event) => update("appName", event.target.value)} aria-invalid={!!nameError} aria-describedby={nameError ? "spot-name-hint spot-error" : "spot-name-hint"} />
      <FieldError id="spot-error" message={nameError} />
      <p id="spot-name-hint" className="mt-2 text-[13px] leading-relaxed text-(--muted)">{dexNameFieldCopy.hint}</p>
      <div className="mt-5 mb-2.5 flex items-center gap-1"><Label htmlFor="spot-contact" className="text-sm font-medium text-(--secondary-text)">Contact <span className="font-normal text-(--muted)">(optional)</span></Label></div>
      <Input id="spot-contact" name="contact" type="text" enterKeyHint="next" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder={contactFieldCopy.placeholder} maxLength={MAX_CONTACT_LENGTH} value={draft.contact} onChange={(event) => update("contact", event.target.value)} aria-invalid={!!contactError} aria-describedby={contactError ? "spot-contact-hint spot-contact-error" : "spot-contact-hint"} />
      <FieldError id="spot-contact-error" message={contactError} />
      <p id="spot-contact-hint" className="mt-2 text-[13px] leading-relaxed text-(--muted)">{contactFieldCopy.hint}</p>
    </>
  );
}
