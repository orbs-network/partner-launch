import type { IncomingMessage, ServerResponse } from "node:http";
import { manualReferralDetails } from "./manual-referral.js";
import { readDepositReceipt } from "../src/features/onboarding/deposit-receipt-summary.js";
import { verifiedPerpsFunding } from "./perps-verified-funding.js";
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

export function perpsSubmitHandler(request: IncomingMessage, response: ServerResponse, options: { database?: Pool; referralStatus?: typeof submissionReferralStatus; fundingStatus?: typeof verifiedPerpsFunding } = {}): Promise<void> {
  return setupNotificationHandler(request, response, {
    database: options.database,
    unavailable: "Perps submission is not available yet. Your details are kept here; please try again later.",
    prepare(body) {
      const setup = preparePerpsRequest(body);
      if (!isRecord(body) || typeof body.requestId !== "string" || typeof body.accessToken !== "string") throw new Error("Check your submission and try again.");
      const chain = chainById(setup.chainIds[0])!;
      if (setup.ownerWallets.length) throw new NotificationRequestError(400, "Additional owners require wallet verification.");
      const depositTxHash = body.depositTxHash;
      if (depositTxHash !== undefined && (typeof depositTxHash !== "string" || !/^0x[0-9a-f]{64}$/i.test(depositTxHash))) throw new NotificationRequestError(400, "Enter a valid deposit transaction hash.");
      const receipt = readDepositReceipt(body.depositReceipt, {
        hash: depositTxHash as Hash | undefined, payer: setup.ownerWallet as Address, chainId: chain.id,
      });
      const text = [
        "New Perps workspace request",
        ...(depositTxHash ? [`Verified deposit: ${chain.blockExplorers.default.url}/tx/${depositTxHash}`] : ["Trading account funding verified."]),
        ...(receipt ? [
          `Wallet-reported receipt: ${receipt.amountUsdc} USDC · ${chain.blockExplorers.default.url}/tx/${receipt.transactionHash}`,
          `From: ${receipt.from}`, `To: ${receipt.to}`,
          `Block: ${receipt.blockNumber} · Gas used: ${receipt.gasUsed}`,
        ] : []),
        ...(setup.appName !== setup.affiliateId ? [`DEX name: ${setup.appName}`] : []), `Dex ID: ${setup.affiliateId}`,
        ...(setup.integrationMode ? [`Integration: ${setup.integrationMode === "ui" ? "Complete trading DEX" : "API integration"}`] : []),
        ...(setup.appUrl ? [`DEX URL: ${setup.appUrl}`] : []),
        `Network: ${chain.name} (${chain.id})`, `Dex ID owner wallet: ${setup.ownerWallet}`, `Revenue wallet: ${setup.revenueWallet}`,
        `Extra trading fee: ${formatBuilderFeePercent(setup.builderFeeTenthsBps)}%`,
        `Contact: ${setup.contact ?? "Not provided"}`,
      ].join("\n");
      return { submittedAt: new Date().toISOString(), text,
        record: { id: body.requestId, accessToken: body.accessToken, product: "perps" as const,
        ownerWallet: setup.ownerWallet, ownerWallets: setup.ownerWallets, partnerId: null, affiliateId: setup.affiliateId, details: { ...withoutContact(setup), unsignedSubmission: true, ...(depositTxHash ? { reportedDepositTxHash: depositTxHash.toLowerCase(), depositChainId: chain.id } : {}) } } };
    },
    async verifyNewRequest(record, transaction, body) {
      const chainId = (record.details.chainIds as number[])[0];
      const owner = record.ownerWallet as Address;
      let affiliate: Awaited<ReturnType<typeof submissionReferralStatus>>;
      try { affiliate = await (options.referralStatus ?? submissionReferralStatus)(record.affiliateId!, chainId, owner); }
      catch { throw new NotificationRequestError(503, "The Perps registry is unavailable. Your setup is saved here. Retry submission shortly."); }
      if (affiliate.otherCode) throw new NotificationRequestError(409, "This wallet already owns a different DEX ID.");
      if (affiliate.registered && affiliate.creatorAddress?.toLowerCase() !== owner.toLowerCase()) throw new NotificationRequestError(403, "This wallet does not own the Dex ID.");
      let funding;
      try {
        funding = await (options.fundingStatus ?? verifiedPerpsFunding)(transaction, chainId, owner, record.details.reportedDepositTxHash as Hash | undefined);
      } catch {
        throw new NotificationRequestError(503, "Funding verification is unavailable. Retry the check before submitting.");
      }
      if (!funding.hasDeposited) throw new NotificationRequestError(409, "Complete your trading account deposit before submitting.");
      const manual = affiliate.registered ? undefined : await manualReferralDetails(chainId, owner, record.affiliateId!, isRecord(body) ? body.referral : undefined);
      await transaction.query("UPDATE portal_setup_requests SET verified_funding = 'deposit' WHERE id = $1", [record.id]);
      return manual;
    },
  });
}
