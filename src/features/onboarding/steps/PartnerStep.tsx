import { FieldError } from "@/components/ui/field-error";
import { FieldHelp } from "@/components/FieldHelp";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_CONTACT_LENGTH, validateContact } from "@/lib/contact";
import { useOnboardingStore } from "../store";
import { AFFILIATE_ID_HELP } from "../affiliate-id-help";
import { useExistingAffiliate } from "../hooks/useExistingAffiliate";
import { useAccount } from "wagmi";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useWalletRequests } from "@/features/pending-requests/wallet-requests-context";
import { workspaceHref } from "@/features/pending-requests/workspace-location";

export function PartnerStep({ error = "", unavailable = false, disabled = false }: { error?: string; unavailable?: boolean; disabled?: boolean }) {
  const partnerName = useOnboardingStore((state) => state.partnerName);
  const setDexName = useOnboardingStore((state) => state.setDexName);
  const contact = useOnboardingStore((state) => state.contact ?? "");
  const setContact = useOnboardingStore((state) => state.setContact);
  const existing = useExistingAffiliate();
  const { isConnected } = useAccount();
  const { openConnectModal } = useConnectModal();
  const workspaces = useWalletRequests();
  const workspace = existing.data && workspaces.requests.find(item => item.kind === "perps" && item.affiliateId?.toLowerCase() === existing.data);
  // Two fields share this step's error; after an attempt, show each field's own message.
  const contactError = error ? validateContact(contact) : undefined;
  const nameError = error && error !== contactError ? error : "";
  return (
    <div>
      {!isConnected ? <button type="button" onClick={openConnectModal} disabled={disabled || !openConnectModal} className="mb-4 min-h-11 text-sm text-(--link) hover:underline">Connect your wallet to check for an existing affiliate ID</button> : null}
      {existing.data ? <div className="mb-4 rounded-xl bg-(--control-bg) p-4 text-sm text-(--secondary-text)">
        <p>Your wallet already has affiliate ID <strong>{existing.data}</strong>. We’ll check your Perps balance on your selected network.</p>
        {workspace ? <a className="mt-2 inline-flex min-h-11 items-center text-(--link) hover:underline" href={workspaceHref(workspace)}>Open workspace</a> : <button type="button" disabled={disabled} onClick={() => setDexName(existing.data!)} className="mt-2 min-h-11 text-(--link) hover:underline">Use this affiliate ID</button>}
      </div> : null}
      <div className="mb-2.5 flex items-center gap-1">
        <Label htmlFor="partner-name" className="text-sm font-medium text-(--secondary-text)">Affiliate ID</Label><FieldHelp label="Affiliate ID">{AFFILIATE_ID_HELP}</FieldHelp>
      </div>
      <Input
        id="partner-name"
        name="affiliateId"
        placeholder="e.g. harbor_exchange"
        autoComplete="off"
        autoCapitalize="none"
        enterKeyHint="next"
        autoCorrect="off"
        spellCheck={false}
        value={partnerName}
        maxLength={30}
        disabled={disabled}
        onChange={(event) => setDexName(event.target.value)}
        aria-invalid={!!nameError}
        aria-describedby={nameError ? "partner-name-hint partner-error" : "partner-name-hint"}
      />
      <FieldError id="partner-error" message={nameError} />
      <p id="partner-name-hint" className="mt-2 text-[13px] leading-relaxed text-(--muted)">Choose a unique ID to identify your DEX and attribute referral activity. Use up to 30 lowercase letters, numbers, underscores or hyphens.</p>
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
