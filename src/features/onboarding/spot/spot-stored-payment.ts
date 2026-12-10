import { originalSpotCandidate } from "./app-id";
import { directSpotFeeTag, legacySpotFeeTag } from "./direct-spot-fee";
import type { SpotPayment, WalletSpotPayments } from "./spot-payment-client";
import type { Address } from "viem";

export function transferTarget(wallet: WalletSpotPayments, address: Address, base: string, paymentId: string, partnerId: string, recovered: boolean) {
  const row = wallet.payments.find(p => p.verified && !!p.hash && originalSpotCandidate(base, p.requested) &&
    (p.assigned || p.requested?.toLowerCase() === base.toLowerCase()) && (!p.requestId || p.requestId === paymentId ||
    p.tag === legacySpotFeeTag(address.toLowerCase(), p.requested, paymentId) || (recovered && p.assigned === partnerId.toLowerCase())));
  const id = row?.requestId ?? paymentId;
  const tag = row ? row.tag : directSpotFeeTag(address, base);
  const quote = wallet.quote;
  return { id, quote: row ? undefined : quote, recipient: row?.recipient ?? quote.recipient,
    amount: BigInt(row?.amount ?? quote.amount), tag, hash: row?.hash ?? undefined,
    verified: row?.verified ?? false, assignedPartnerId: originalSpotCandidate(base, row?.assigned) };
}

export function storedSpotPayment(target: ReturnType<typeof transferTarget>): SpotPayment {
  const details = { id: target.id, tag: target.tag, quote: target.quote, assignedPartnerId: target.assignedPartnerId };
  return target.verified && target.hash ? { ...details, state: "paid", hash: target.hash } : { ...details, state: "unpaid" };
}
