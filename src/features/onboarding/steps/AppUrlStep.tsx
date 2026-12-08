import { CircleAlert } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError } from "@/components/ui/field-error";
import { MAX_DEX_URL_LENGTH, validateDexUrl, withUrlScheme } from "@/lib/dex-url";
import { useOnboardingStore } from "../store";

export function AppUrlStep({ error, disabled }: { error: string; disabled: boolean }) {
  const url = useOnboardingStore(state => state.appUrl ?? "");
  const setUrl = useOnboardingStore(state => state.setAppUrl);
  const urlError = error ? validateDexUrl(withUrlScheme(url)) : undefined;
  return <DexUrlField url={url} onChange={setUrl} error={urlError} disabled={disabled} />;
}

export function DexUrlField({ url, onChange, error: urlError, disabled }: {
  url: string; onChange: (url: string) => void; error?: string; disabled: boolean;
}) {
  return <>
    <Label htmlFor="app-url" className="text-sm font-medium text-(--secondary-text)">DEX URL <span className="font-normal text-(--muted)">(optional)</span></Label>
    <Input id="app-url" name="appUrl" type="url" inputMode="url" autoComplete="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="https://your-dex.com" maxLength={MAX_DEX_URL_LENGTH + 1} value={url} onChange={event => onChange(event.target.value)} disabled={disabled} aria-invalid={!!urlError} aria-describedby={urlError ? "app-url-help app-url-error" : "app-url-help"} className="mt-2.5" />
    <FieldError id="app-url-error" message={urlError} />
    <div id="app-url-help" className="mt-4 flex items-start gap-3 rounded-2xl border border-(--edge) bg-(--primary-soft) p-4 text-(--text)">
      <CircleAlert size={19} className="mt-0.5 shrink-0 text-(--link)" aria-hidden="true" />
      <div className="min-w-0"><p className="text-sm font-semibold">Website access for trading</p><p className="mt-1 text-[13px] leading-[1.65] text-(--secondary-text)">Your DEX URL must use HTTPS. If you don’t have it yet, leave this field blank and add it later in My workspaces. The Perps API must allow your website origin before trading goes live.</p></div>
    </div>
  </>;
}
