import { toast } from "sonner";
import { AFFILIATE_ID_HELP } from "../affiliate-id-help";
import { SetupSummaryRow } from "./SetupSummaryRow";
import { ReviewFieldDialog } from "./ReviewFieldDialog";
import { FieldError } from "@/components/ui/field-error";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useOnboardingStore } from "../store";
import { validateAffiliateId } from "../affiliate-id";
import type { useReviewAffiliate } from "../hooks/useReviewAffiliate";

export function ReviewAffiliateRow({ affiliate, disabled, onBusyChange }: { onBusyChange: (busy: boolean) => void; affiliate: ReturnType<typeof useReviewAffiliate>; disabled: boolean }) {
  const { partnerName, setPartnerName } = useOnboardingStore();
  const shownCode = affiliate.resolvedId || partnerName.toUpperCase();
  const edit = affiliate.editable && <ReviewFieldDialog key={affiliate.editorScope} label="Affiliate ID" description="Choose the Affiliate ID you’ll share for this DEX."
        value={shownCode} hideDisabledTrigger disabled={disabled || affiliate.loading} validate={validateAffiliateId}
        onSave={value => { setPartnerName(value, "custom"); toast.success("Affiliate ID saved", { description: value }); }} saveLabel="Save" checkBeforeSave={affiliate.checkEdit} onBusyChange={onBusyChange}>
        {(value, change, error) => <>
          <Label htmlFor="custom-affiliate" className="mb-2 block">Affiliate ID</Label>
          <Input id="custom-affiliate" value={value} onChange={event => change(event.target.value.replace(/[a-z]/g, letter => letter.toUpperCase()))} maxLength={30}
            autoCapitalize="characters" autoComplete="off" spellCheck={false} aria-invalid={!!error} aria-describedby={error ? "affiliate-error" : undefined} />
          <FieldError id="affiliate-error" message={error} />
        </>}
      </ReviewFieldDialog>;
  const feedback = affiliate.failed ? <p role="alert" className="mt-2 text-sm">Couldn’t check your Affiliate ID. <button type="button" className="min-h-11 text-(--link) underline" onClick={affiliate.retry}>Try again</button></p> : null;
  return <SetupSummaryRow label="Affiliate ID" help={AFFILIATE_ID_HELP} edit={edit} feedback={feedback}>
    {affiliate.loading ? <div role="status" aria-label="Checking Affiliate ID"><Skeleton className="h-5 w-32 max-w-full" /></div> :
      <span className="font-medium">{shownCode || (affiliate.connected ? "Unavailable" : "Connect your wallet to check your Affiliate ID.")}</span>}
    {!affiliate.loading && affiliate.walletHasId && (
      <p className="mt-1 text-[13px] leading-5 text-(--muted)">This wallet already has an Affiliate ID. It cannot be changed.</p>
    )}
  </SetupSummaryRow>;
}
