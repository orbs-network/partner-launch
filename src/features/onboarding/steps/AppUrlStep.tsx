import { CircleAlert } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError } from "@/components/ui/field-error";
import { MAX_CONTACT_LENGTH, validateContact } from "@/lib/contact";
import { MAX_DEX_URL_LENGTH, validateDexUrl, withUrlScheme } from "@/lib/dex-url";
import { useOnboardingStore } from "../store";

export function AppUrlStep({ error, disabled }: { error: string; disabled: boolean }) {
  const url = useOnboardingStore(state => state.appUrl ?? "");
  const setUrl = useOnboardingStore(state => state.setAppUrl);
  const contact = useOnboardingStore(state => state.contact ?? "");
  const setContact = useOnboardingStore(state => state.setContact);
  const isApi = useOnboardingStore(state => state.integrationMode === "api");
  const urlError = error && !isApi ? validateDexUrl(url) : undefined;
  const contactError = error ? validateContact(contact) : undefined;
  return <>
    <Label htmlFor="partner-contact" className="text-sm font-medium text-(--secondary-text)">Contact <span className="font-normal text-(--muted)">(optional)</span></Label>
    <Input id="partner-contact" name="contact" placeholder="you@example.com or @telegram" autoComplete="email" maxLength={MAX_CONTACT_LENGTH} value={contact} onChange={event => setContact(event.target.value)} disabled={disabled} aria-invalid={!!contactError} aria-describedby={contactError ? "partner-contact-error" : undefined} className="mt-2.5" />
    <FieldError id="partner-contact-error" message={contactError} />
    <p className={`mt-2 text-[13px] leading-relaxed text-(--muted) ${isApi ? "" : "mb-5"}`}>So our team can reach you if needed.</p>
    {!isApi ? <>
    <Label htmlFor="app-url" className="text-sm font-medium text-(--secondary-text)">DEX URL</Label>
    <Input id="app-url" name="appUrl" type="url" inputMode="url" autoComplete="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="https://your-dex.com" maxLength={MAX_DEX_URL_LENGTH + 1} value={url} onChange={event => setUrl(event.target.value)} onBlur={() => { if (withUrlScheme(url) !== url) setUrl(withUrlScheme(url)); }} disabled={disabled} aria-invalid={!!urlError} aria-describedby={urlError ? "app-url-help app-url-error" : "app-url-help"} className="mt-2.5" />
    <FieldError id="app-url-error" message={urlError} />
    <div id="app-url-help" className="mt-4 flex items-start gap-3 rounded-2xl border border-(--edge) bg-(--primary-soft) p-4 text-(--text)">
      <CircleAlert size={19} className="mt-0.5 shrink-0 text-(--link)" aria-hidden="true" />
    <div className="min-w-0"><p className="text-sm font-semibold">Required before your DEX can work</p><p className="mt-1 text-[13px] leading-[1.65] text-(--secondary-text)">Your DEX needs its URL to work. You can skip for now and add it later from My workspaces.</p></div>
    </div>
    </> : null}
  </>;
}
