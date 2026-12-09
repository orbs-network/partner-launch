import { isAddress, isHash, type Address, type Hex } from "viem";
import { withTimeout } from "@/lib/abort-signal";
import { readLoginSession } from "@/features/login/login-session";
import { isSpotAppIdCandidate } from "./app-id";

export type SpotPayment = {
  state: "unpaid" | "pending" | "paid";
  recipient?: Address;
  id?: string;
  token?: string;
  hash?: Hex;
  tag?: Hex;
  started?: boolean;
  promptAvailable?: boolean;
  assignedPartnerId?: string;
  revertedHash?: Hex;
  nextCursor?: string;
};

export class SpotPaymentError extends Error {
  constructor(message: string, readonly code?: string, readonly status?: number, readonly transactionHash?: Hex) { super(message); }
}

/** Only an unavailable ID before reservation can start a different payment. */
export class SpotIdUnavailable extends SpotPaymentError {}

type PaymentAction = "status" | "reserve" | "prompt" | "check" | "locate" | "recover" | "release";
type PaymentDetails = { id?: string; hash?: Hex; promptId?: string; cursor?: string; receiptToken?: string };

export async function requestSpotPayment(address: Address, partnerId: string, paymentId: string,
  action: PaymentAction, details?: PaymentDetails, signal?: AbortSignal): Promise<SpotPayment> {
  const body = { tagged: true, address, partnerId, paymentId, action, ...details };
  const deadline = withTimeout(signal, 30_000);
  const response = await fetch("/api/spot-payment", {
    method: "POST", headers: { "Content-Type": "application/json" }, signal: deadline,
    body: JSON.stringify({ ...body, proof: readLoginSession(address, window.location.origin) ?? undefined }),
  });
  if (response.status === 408 || response.status === 504) throw new DOMException("Spot payment request timed out.", "TimeoutError");
  const value = await response.json().catch(() => {
    deadline.throwIfAborted();
    return null;
  });
  if (response.status === 409 && value?.code === "spot_app_id_taken" && (action === "status" || action === "reserve"))
    throw new SpotIdUnavailable("This Spot Dex ID is taken.", value.code, response.status);
  if (!response.ok) throw new SpotPaymentError(value?.error || "Couldn’t load your payment. Try again.", value?.code, response.status, details?.hash);
  if (!value || !["unpaid", "pending", "paid"].includes(value.state) ||
    (value.state !== "paid" && !isAddress(value.recipient ?? "")) ||
    (value.state !== "unpaid" && !/^[\da-f-]{36}$/i.test(value.id ?? "")) ||
    (value.state === "paid" && (!isHash(value.hash ?? "") || !/^[\da-f]{64}$/i.test(value.token ?? ""))) ||
    (value.assignedPartnerId !== undefined && (value.state !== "paid" || !isSpotAppIdCandidate(partnerId, value.assignedPartnerId))) ||
    (value.tag != null && !isHash(value.tag)) || (value.hash != null && !isHash(value.hash))) {
    throw new Error("Couldn’t read the payment details. Try again.");
  }
  return value;
}

export function isSpotPaymentTimeout(error: unknown): boolean {
  return error instanceof Error && error.name === "TimeoutError";
}

export function isTemporarySpotPaymentError(error: unknown): boolean {
  return isSpotPaymentTimeout(error) || error instanceof TypeError ||
    (error instanceof SpotPaymentError && (error.status === 429 || (error.status ?? 0) >= 500));
}
