import { validateContact } from "@/lib/contact";
import { validateDexName } from "../dex-identity";
import { contactFieldCopy, dexNameFieldCopy } from "../dex-name-copy";
import { DexNameField, ContactField } from "../components/DexIdentityFields";
import { useOnboardingStore } from "../store";

export function DexNameStep({ error, disabled }: { error: string; disabled: boolean }) {
  const { displayName, contact = "", setDexName, setContact } = useOnboardingStore();
  return <div className="grid gap-5">
    <div><DexNameField {...dexNameFieldCopy} value={displayName} onChange={setDexName} disabled={disabled} error={error ? validateDexName(displayName) : undefined} /></div>
    <div><ContactField {...contactFieldCopy} value={contact} onChange={setContact} disabled={disabled} error={error ? validateContact(contact) : undefined} /></div>
  </div>;
}
