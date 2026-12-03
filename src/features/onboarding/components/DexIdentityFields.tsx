import { Input } from "@/components/ui/input";
import { MAX_CONTACT_LENGTH } from "@/lib/contact";
import { Label } from "@/components/ui/label";
import { FieldError } from "@/components/ui/field-error";

interface TextFieldProps {
  value: string;
  onChange: (value: string) => void;
  error?: string;
  disabled: boolean;
}

export function DexNameField({ value, onChange, error, disabled }: TextFieldProps) {
  return <>
    <Label htmlFor="dex-name" className="mb-2.5 block">DEX name</Label>
    <Input id="dex-name" name="dexName" placeholder="e.g. Orbit Markets" value={value} disabled={disabled}
      autoComplete="organization" enterKeyHint="next" aria-invalid={!!error} aria-describedby={error ? "dex-name-error" : undefined}
      onChange={event => onChange(event.target.value)} />
    <FieldError id="dex-name-error" message={error} />
  </>;
}

export function ContactField({ value, onChange, error, disabled }: TextFieldProps) {
  return <>
    <Label htmlFor="partner-contact" className="text-sm font-medium text-(--secondary-text)">Contact <span className="font-normal text-(--muted)">(optional)</span></Label>
    <Input id="partner-contact" name="contact" placeholder="you@example.com or @telegram" autoComplete="email" maxLength={MAX_CONTACT_LENGTH} value={value} onChange={event => onChange(event.target.value)} disabled={disabled} aria-invalid={!!error} aria-describedby={error ? "partner-contact-error" : undefined} className="mt-2.5" />
    <FieldError id="partner-contact-error" message={error} />
  </>;
}
