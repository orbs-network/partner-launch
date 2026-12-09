import { isHash, type Address, type Hex } from "viem";
import { withTimeout } from "../../../lib/abort-signal";
import { readLoginSession } from "../../login/login-session";
import { isSpotAppIdCandidate } from "./app-id";
import { spotFeeRecoveryMessage } from "./spot-fee-recovery-message";
import type { SpotPayment } from "./spot-payment-client";

export async function recoverSpotPayment(address: Address, base: string, paymentId: string,
  sign: (args: { account: Address; message: string }) => Promise<Hex>, assertCurrent: () => void) {
  const origin = window.location.origin;
  const proof = readLoginSession(address, origin) ?? undefined;
  async function lookup(recovery?: { hash: Hex; issuedAt: string; signature: Hex }) {
    assertCurrent();
    const response = await fetch("/api/spot-payment", {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: withTimeout(undefined, 30_000),
      body: JSON.stringify({ action: "lookup-fee", tagged: true, address, partnerId: base, paymentId, proof, recovery }),
    });
    if (!response.ok) throw new Error("Couldn’t verify your earlier Spot fee. Try again before paying.");
    const payment = await response.json();
    assertCurrent();
    return payment;
  }
  let payment = await lookup();
  if (payment?.state === "unpaid") return;
  if (payment?.state === "verify" && isHash(payment.hash) && isSpotAppIdCandidate(base, payment.requestedPartnerId) &&
      isSpotAppIdCandidate(payment.requestedPartnerId, payment.assignedPartnerId)) {
    const { hash, assignedPartnerId: partnerId } = payment;
    const issuedAt = new Date().toISOString();
    const signature = await sign({ account: address, message: spotFeeRecoveryMessage({ address, origin, partnerId, hash, paymentId, issuedAt }) });
    payment = await lookup({ hash, issuedAt, signature });
    if (payment?.hash !== hash || payment.assignedPartnerId !== partnerId) throw new Error("The earlier payment changed. Check it again.");
  }
  if (payment?.state !== "paid" || !isHash(payment.hash ?? "") || !isSpotAppIdCandidate(base, payment.requestedPartnerId) ||
      !isSpotAppIdCandidate(payment.requestedPartnerId, payment.assignedPartnerId) || !/^[\da-f-]{36}$/i.test(payment.id) ||
      !/^[a-f0-9]{64}$/i.test(payment.token)) throw new Error("The earlier payment could not be verified.");
  return payment as SpotPayment & { requestedPartnerId: string; assignedPartnerId: string; token: string };
}
