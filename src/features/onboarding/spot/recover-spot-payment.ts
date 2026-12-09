import type { Address, Hex } from "viem";
import { postAsWallet } from "../../pending-requests/workspace-auth";
import { isSpotAppIdCandidate } from "./app-id";
import type { SpotPayment } from "./spot-payment-client";

export async function recoverSpotPayment(address: Address, base: string, paymentId: string,
  sign: (args: { account: Address; message: string }) => Promise<Hex>, assertCurrent: () => void) {
  const response = await postAsWallet("/api/spot-payment", {
    action: "owner-lookup", tagged: true, partnerId: base, paymentId,
  }, address, sign, assertCurrent, { requiresProof: true });
  if (!response.ok) throw new Error("Couldn’t check your earlier Spot fee. Try again before paying.");
  const payment = await response.json();
  if (payment.state === "unpaid") return;
  if (payment.state !== "paid" || !isSpotAppIdCandidate(base, payment.requestedPartnerId) ||
      !isSpotAppIdCandidate(payment.requestedPartnerId, payment.assignedPartnerId) || !/^[\da-f-]{36}$/i.test(payment.id) ||
      !/^[a-f0-9]{64}$/i.test(payment.token)) throw new Error("The earlier payment could not be verified.");
  return payment as SpotPayment & { requestedPartnerId: string; assignedPartnerId: string };
}
