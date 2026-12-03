import type { IncomingMessage, ServerResponse } from "node:http";
import { readDepositReceipt } from "../src/features/onboarding/deposit-receipt-summary.js";
import type { Address, Hash } from "viem";
import { preparePerpsRequest } from "../src/features/onboarding/perps-request.js";
import { formatBuilderFeePercent } from "../src/features/onboarding/builder-fee.js";
import { chainById } from "../src/config/supported-chains.js";
import { NotificationRequestError, setupNotificationHandler } from "./setup-notification.js";
import { isRecord } from "../src/features/onboarding/terms-policy.js";
import { submissionReferralStatus } from "./referral-registry.js";
import type { Pool } from "pg";

/** Contact goes only to the team's Telegram message; it is never stored. */
function withoutContact<T extends { contact?: string }>(setup: T): Omit<T, "contact"> {
  const details: Partial<T> = { ...setup };
  delete details.contact;
  return details as Omit<T, "contact">;
}

export function perpsSubmitHandler(request: IncomingMessage, response: ServerResponse, options: { database?: Pool; referralStatus?: typeof submissionReferralStatus } = {}): Promise<void> {
  return setupNotificationHandler(request, response, {
    database: options.database,
    unavailable: "Perps submission is not available yet. Your details are kept here; please try again later.",
    async prepare(body) {
      const setup = preparePerpsRequest(body);
      if (!isRecord(body) || typeof body.requestId !== "string" || typeof body.accessToken !== "string") throw new Error("Check your submission and try again.");
      const chain = chainById(setup.chainIds[0])!;
      if (setup.ownerWallets.length) throw new NotificationRequestError(400, "Additional owners require wallet verification.");
      const depositTxHash = body.depositTxHash;
      if (depositTxHash !== undefined && (typeof depositTxHash !== "string" || !/^0x[0-9a-f]{64}$/i.test(depositTxHash))) throw new NotificationRequestError(400, "Enter a valid deposit transaction hash.");
      const reusedBalance = body.reuseBalance === true && !depositTxHash;
      const receipt = (depositTxHash || reusedBalance) ? readDepositReceipt(body.depositReceipt, {
        hash: depositTxHash as Hash | undefined, payer: setup.ownerWallet as Address, chainId: chain.id,
      }) : undefined;
      let affiliate: Awaited<ReturnType<typeof submissionReferralStatus>>;
      try { affiliate = await (options.referralStatus ?? submissionReferralStatus)(setup.affiliateId, chain.id, setup.ownerWallet); }
      catch { throw new NotificationRequestError(503, "The Perps registry is unavailable. Your setup is saved here. Retry submission shortly."); }
      if (!affiliate.registered) throw new NotificationRequestError(409, "Your Affiliate ID isn’t registered on this network yet. Retry submission shortly.");
      if (affiliate.creatorAddress?.toLowerCase() !== setup.ownerWallet.toLowerCase()) throw new NotificationRequestError(403, "This wallet does not own the Affiliate ID.");
      const text = [
        "New Perps setup request",
        ...(reusedBalance ? ["Funding (reported): Deposit step skipped for a previously funded Perps account."] : []),
        ...(depositTxHash ? [`Reported deposit (unverified): ${chain.blockExplorers.default.url}/tx/${depositTxHash}`] : []),
        ...(reusedBalance && receipt ? [`Previous deposit (unverified): ${chain.blockExplorers.default.url}/tx/${receipt.transactionHash}`] : []),
        ...(receipt ? [
          `Deposit receipt: ${receipt.status} · ${receipt.amountUsdc} USDC`,
          `From: ${receipt.from}`, `To: ${receipt.to}`,
          `Block: ${receipt.blockNumber} · Gas used: ${receipt.gasUsed}`,
        ] : [depositTxHash ? "Deposit receipt details unavailable." : "No deposit receipt was supplied for this setup."]),
        ...(setup.appName !== setup.affiliateId ? [`DEX name: ${setup.appName}`] : []), `Affiliate ID: ${setup.affiliateId}`,
        ...(setup.integrationMode ? [`Integration: ${setup.integrationMode === "ui" ? "Complete trading DEX" : "API integration"}`] : []),
        ...(setup.appUrl ? [`DEX URL: ${setup.appUrl}`] : []),
        `Network: ${chain.name} (${chain.id})`, `Owner wallet (unverified): ${setup.ownerWallet}`, `Revenue wallet: ${setup.revenueWallet}`,
        `Extra trading fee: ${formatBuilderFeePercent(setup.builderFeeTenthsBps)}%`,
        `Contact: ${setup.contact ?? "Not provided"}`,
      ].join("\n");
      return { submittedAt: new Date().toISOString(), text,
        record: { id: body.requestId, accessToken: body.accessToken, product: "perps" as const,
        ownerWallet: setup.ownerWallet, ownerWallets: setup.ownerWallets, partnerId: null, affiliateId: setup.affiliateId, details: { ...withoutContact(setup), unsignedSubmission: true, ...(depositTxHash ? { reportedDepositTxHash: depositTxHash.toLowerCase(), depositChainId: chain.id } : {}) } } };
    },
  });
}
