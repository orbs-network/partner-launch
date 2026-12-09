import { Input } from "@/components/ui/input";
import { MAX_CONTACT_LENGTH } from "@/lib/contact";
import { Label } from "@/components/ui/label";
import { FieldError } from "@/components/ui/field-error";
import { contactFieldCopy } from "../dex-name-copy";

interface TextFieldProps {
  value: string;
  onChange: (value: string) => void;
  error?: string;
  disabled: boolean;
  hint?: string;
  placeholder?: string;
}

export function DexNameField({ value, onChange, error, disabled, hint, placeholder = "e.g. Orbit Markets" }: TextFieldProps) {
  return <>
    <Label htmlFor="dex-name" className="mb-2.5 block">DEX name</Label>
    <Input id="dex-name" name="dexName" placeholder={placeholder} value={value} disabled={disabled}
      autoComplete="organization" enterKeyHint="next" aria-invalid={!!error} aria-describedby={[hint && "dex-name-hint", error && "dex-name-error"].filter(Boolean).join(" ") || undefined}
      onChange={event => onChange(event.target.value)} />
    <FieldError id="dex-name-error" message={error} />
    {hint && <p id="dex-name-hint" className="mt-2 text-[13px] leading-relaxed text-(--muted)">{hint}</p>}
  </>;
}

export function ContactField({ value, onChange, error, disabled, hint, placeholder = contactFieldCopy.placeholder }: TextFieldProps) {
  return <>
    <Label htmlFor="partner-contact" className="text-sm font-medium text-(--secondary-text)">Contact <span className="font-normal text-(--muted)">(optional)</span></Label>
    <Input id="partner-contact" name="contact" placeholder={placeholder} autoComplete="email" maxLength={MAX_CONTACT_LENGTH} value={value} onChange={event => onChange(event.target.value)} disabled={disabled} aria-invalid={!!error} aria-describedby={[hint && "partner-contact-hint", error && "partner-contact-error"].filter(Boolean).join(" ") || undefined} className="mt-2.5" />
    <FieldError id="partner-contact-error" message={error} />
    {hint && <p id="partner-contact-hint" className="mt-2 text-[13px] leading-relaxed text-(--muted)">{hint}</p>}
  </>;
}
