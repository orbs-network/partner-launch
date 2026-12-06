import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { useSpotDeploymentFee } from "./useSpotDeploymentFee";

export function SpotPaymentFeedback({ fee, error }: { fee: ReturnType<typeof useSpotDeploymentFee>; error: string }) {
  return <div className="mt-4 space-y-3 text-sm">
    {fee.payment?.recipient && fee.payment.state === "unpaid" ? <p className="text-(--muted)">Recipient on Arbitrum: <span className="font-mono break-all text-(--text)">{fee.payment.recipient}</span></p> : null}
    {fee.payment?.state === "pending" ? <div className="space-y-2">
      <p className="text-(--muted)">A payment is in progress. Check its status before paying again.</p>
      <Label htmlFor="spot-payment-hash">Transaction hash</Label>
      <Input id="spot-payment-hash" value={fee.hash} onChange={event => fee.setHash(event.target.value)} disabled={fee.busy} placeholder="0x…" autoComplete="off" spellCheck={false} className="font-mono text-sm" />
      <p className="text-xs text-(--muted)">If needed, paste the hash from your wallet’s Arbitrum activity.</p>
    </div> : null}
    {fee.payment?.state === "paid" ? <p role="status" className="text-(--friendly-mint)">Payment confirmed. You can submit your setup.</p> : null}
    {error ? <p role="alert" className="text-(--danger)">{error}</p> : null}
  </div>;
}
