import { FieldError } from "@/components/ui/field-error";
import { FieldHelp } from "@/components/FieldHelp";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_CONTACT_LENGTH, validateContact } from "@/lib/contact";
import { useOnboardingStore } from "../store";
import { AFFILIATE_ID_HELP } from "../affiliate-id-help";

export function PartnerStep({ error = "", unavailable = false, disabled = false }: { error?: string; unavailable?: boolean; disabled?: boolean }) {
  const displayName = useOnboardingStore((state) => state.displayName);
  const partnerName = useOnboardingStore((state) => state.partnerName);
  const setDexName = useOnboardingStore((state) => state.setDexName);
  const contact = useOnboardingStore((state) => state.contact ?? "");
  const setContact = useOnboardingStore((state) => state.setContact);
  // Two fields share this step's error; after an attempt, show each field's own message.
  const contactError = error ? validateContact(contact) : undefined;
  const nameError = error && error !== contactError ? error : "";
  return (
    <div>
      <div className="mb-2.5 flex items-center gap-1">
        <Label htmlFor="partner-name" className="text-sm font-medium text-(--secondary-text)">DEX name</Label>
      </div>
      <Input
        id="partner-name"
        name="displayName"
        placeholder="e.g. Harbor Exchange"
        autoComplete="off"
        autoCapitalize="words"
        enterKeyHint="next"
        autoCorrect="off"
        spellCheck={false}
        value={displayName || partnerName}
        minLength={3}
        maxLength={80}
        disabled={disabled}
        onChange={(event) => setDexName(event.target.value)}
        aria-invalid={!!nameError}
        aria-describedby={nameError ? "partner-name-hint partner-error" : "partner-name-hint"}
      />
      <FieldError id="partner-error" message={nameError} />
      <p id="partner-name-hint" className="mt-2 text-[13px] leading-relaxed text-(--muted)">We’ll use this name to create a unique <FieldHelp label="Affiliate ID" textTrigger="affiliate ID">{AFFILIATE_ID_HELP}</FieldHelp> for your DEX. You’ll use it in your integration to attribute referral activity to your DEX.</p>
      <div className="mt-5 mb-2.5 flex items-center gap-1">
        <Label htmlFor="partner-contact" className="text-sm font-medium text-(--secondary-text)">Contact <span className="font-normal text-(--muted)">(optional)</span></Label>
      </div>
      <Input
        id="partner-contact"
        name="contact"
        type="text"
        placeholder="you@example.com or @telegram"
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="next"
        maxLength={MAX_CONTACT_LENGTH}
        disabled={disabled}
        value={contact}
        onChange={(event) => setContact(event.target.value)}
        aria-invalid={!!contactError}
        aria-describedby={contactError ? "partner-contact-hint partner-contact-error" : "partner-contact-hint"}
      />
      <FieldError id="partner-contact-error" message={contactError} />
      <p id="partner-contact-hint" className="mt-2 text-[13px] leading-relaxed text-(--muted)">So our team can reach you if needed.</p>
      {unavailable ? <p role="alert" className="mt-4 rounded-xl border border-(--warning-border) bg-(--warning-bg) p-3 text-sm text-(--warning-text)">We couldn’t check affiliate ID availability. Please try again.</p> : null}
    </div>
  );
}
