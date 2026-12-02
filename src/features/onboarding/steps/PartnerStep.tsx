import { FieldError } from "@/components/ui/field-error";
import { FieldHelp } from "@/components/FieldHelp";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Link2 } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useOnboardingStore } from "../store";
import { AFFILIATE_ID_HELP } from "../affiliate-id-help";
import { useAccount } from "wagmi";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useWalletRequests } from "@/features/pending-requests/wallet-requests-context";
import { workspaceHref } from "@/features/pending-requests/workspace-location";

export function PartnerStep({ error = "", disabled = false, existingAffiliate, checkingExisting, lookupError, onRetry, onEnter }: { error?: string; disabled?: boolean; existingAffiliate?: string | null; checkingExisting: boolean; lookupError: boolean; onRetry: () => void; onEnter: () => void }) {
  const partnerName = useOnboardingStore((state) => state.partnerName);
  const setDexName = useOnboardingStore((state) => state.setDexName);
  const { isConnected } = useAccount();
  const { openConnectModal } = useConnectModal();
  const workspaces = useWalletRequests();
  const workspace = existingAffiliate && workspaces.requests.find(item => item.kind === "perps" && item.affiliateId?.toLowerCase() === existingAffiliate);
  const nameError = error;
  return (
    <div>
      {!isConnected ? <button type="button" onClick={openConnectModal} disabled={disabled || !openConnectModal} className="mb-4 min-h-11 text-sm text-(--link) hover:underline">Connect your wallet to check for an existing affiliate ID</button> : null}
      {checkingExisting ? <div role="status" aria-label="Checking for an existing affiliate ID" className="mb-4 flex items-center gap-3 rounded-2xl border border-(--edge) bg-(--control-bg) p-4"><Skeleton className="size-10 shrink-0 rounded-xl" /><div className="grid flex-1 gap-2"><Skeleton className="h-3 w-48 max-w-full" /><Skeleton className="h-4 w-28" /></div></div> : lookupError ? <p role="alert" className="mb-4 rounded-xl border border-(--warning-border) bg-(--warning-bg) p-3 text-sm text-(--warning-text)">We couldn’t check your affiliate ID. <button type="button" className="min-h-11 underline" disabled={disabled} onClick={onRetry}>Try again</button></p> : existingAffiliate ? <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-(--edge) bg-(--control-bg) p-4 sm:flex-row sm:items-center sm:gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-(--primary-soft) text-(--link)" aria-hidden="true"><Link2 size={19} /></span>
          <div className="min-w-0">
            <p className="text-[13px] leading-5 text-(--muted)">Your wallet already has an affiliate ID</p>
            <p className="mt-0.5 break-all text-sm font-semibold text-(--text)">{existingAffiliate}</p>
          </div>
        </div>
        {workspace ? <Button asChild variant="secondary" size="sm" className="h-auto min-h-11 self-start rounded-xl px-4 py-2 text-[13px] sm:self-center"><a href={workspaceHref(workspace)}>Open workspace</a></Button> : null}
      </div> : null}
      {!checkingExisting && !lookupError && !existingAffiliate ? <>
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
        onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); onEnter(); } }}
        aria-invalid={!!nameError}
        aria-describedby={nameError ? "partner-name-hint partner-error" : "partner-name-hint"}
      />
      <FieldError id="partner-error" message={nameError} />
      <p id="partner-name-hint" className="mt-2 text-[13px] leading-relaxed text-(--muted)">Choose a unique ID to identify your DEX and attribute referral activity.</p>
      </> : error ? <FieldError id="partner-error" message={error} /> : null}
    </div>
  );
}
