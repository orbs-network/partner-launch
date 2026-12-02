import type { IncomingMessage, ServerResponse } from "node:http";
import { preparePerpsRequest } from "../src/features/onboarding/perps-request.js";
import { formatBuilderFeePercent } from "../src/features/onboarding/builder-fee.js";
import { chainById } from "../src/config/supported-chains.js";
import { NotificationRequestError, setupNotificationHandler } from "./setup-notification.js";
import { isRecord } from "../src/features/onboarding/terms-policy.js";
import { authenticateWallet } from "./wallet-session.js";
import { referralCodeStatus } from "./affiliate-availability.js";
import { hasPerpsTradingBalance } from "./perps-account-balance.js";
import { verifyPerpsDepositReceipt } from "./perps-deposit-receipt.js";
import { verifyPerpsSubmissionProof } from "./perps-submission-proof.js";
import { requestDatabase } from "./request-database.js";
import { resolvePerpsDepositTarget } from "./perps-deposit-target.js";
import type { Address, Hash } from "viem";
import type { Pool } from "pg";

/** Contact goes only to the team's Telegram message; it is never stored. */
function withoutContact<T extends { contact?: string }>(setup: T): Omit<T, "contact"> {
  const details: Partial<T> = { ...setup };
  delete details.contact;
  return details as Omit<T, "contact">;
}

export function perpsSubmitHandler(request: IncomingMessage, response: ServerResponse, options: { database?: Pool; verifyReceipt?: typeof verifyPerpsDepositReceipt; authenticate?: typeof authenticateWallet; referralStatus?: typeof referralCodeStatus; checkBalance?: typeof hasPerpsTradingBalance; resolveTarget?: typeof resolvePerpsDepositTarget } = {}): Promise<void> {
  return setupNotificationHandler(request, response, {
    database: options.database,
    unavailable: "Perps submission is not available yet. Your details are kept here; please try again later.",
    async prepare(body) {
      const setup = preparePerpsRequest(body);
      if (!isRecord(body) || typeof body.requestId !== "string" || typeof body.accessToken !== "string") throw new Error("Check your submission and try again.");
      const chain = chainById(setup.chainIds[0])!;
      if (body.depositTxHash !== undefined && (typeof body.depositTxHash !== "string" || !/^0x[0-9a-f]{64}$/i.test(body.depositTxHash))) throw new NotificationRequestError(400, "Enter a valid deposit transaction.");
      const depositTxHash = typeof body.depositTxHash === "string" && /^0x[0-9a-f]{64}$/i.test(body.depositTxHash) ? body.depositTxHash.toLowerCase() as Hash : undefined;
      if (!depositTxHash && body.reuseBalance !== true) throw new NotificationRequestError(400, "A confirmed deposit or verified Perps balance is required before submitting your setup.");
      let owner: string | undefined;
      try {
        if (body.submissionProof !== undefined) {
          if (await verifyPerpsSubmissionProof(body.submissionProof, setup, { requestId: body.requestId, accessToken: body.accessToken }, options.database ?? requestDatabase(), options.resolveTarget)) owner = setup.ownerWallet;
        } else owner = await (options.authenticate ?? authenticateWallet)(request, response, body.proof, "wallet", options.database);
      } catch { throw new NotificationRequestError(503, "Wallet verification is temporarily unavailable."); }
      if (!owner) throw new NotificationRequestError(body.submissionProof ? 403 : 401, "Confirm this setup with the wallet that owns it.");
      if (owner.toLowerCase() !== setup.ownerWallet.toLowerCase()) throw new NotificationRequestError(body.proof ? 403 : 401, "Sign in with the wallet used for this setup.");
      let affiliate: Awaited<ReturnType<typeof referralCodeStatus>>;
      try { affiliate = await (options.referralStatus ?? referralCodeStatus)(setup.affiliateId); }
      catch { throw new NotificationRequestError(503, "Your affiliate ID could not be verified. Try again."); }
      if (!affiliate.registered || affiliate.creatorAddress?.toLowerCase() !== owner.toLowerCase()) throw new NotificationRequestError(403, "This wallet does not own the affiliate ID.");
      let receiptDetails: Record<string, unknown> | undefined;
      if (depositTxHash) {
        try {
          const receipt = await (options.verifyReceipt ?? verifyPerpsDepositReceipt)(chain.id, setup.ownerWallet as Address, depositTxHash);
          const parsed: unknown = JSON.parse(receipt);
          if (!isRecord(parsed)) throw new Error("Invalid receipt");
          receiptDetails = parsed;
        } catch { throw new NotificationRequestError(503, "The deposit receipt could not be verified. Check your transaction and try again."); }
      } else {
        let funded: boolean;
        try { funded = await (options.checkBalance ?? hasPerpsTradingBalance)(chain.id, setup.ownerWallet as Address); }
        catch { throw new NotificationRequestError(503, "Your Perps balance could not be verified. Try again."); }
        if (!funded) throw new NotificationRequestError(409, "Your Perps balance is below the required amount. Return to the deposit step.");
      }
      const text = [
        "New Perps setup request",
        ...(depositTxHash ? [
          `Deposit transaction: ${depositTxHash}`,
          `Deposit explorer: ${chain.blockExplorers.default.url.replace(/\/$/, "")}/tx/${depositTxHash}`,
          ...(typeof receiptDetails?.status === "string" ? [`Deposit status: ${receiptDetails.status}`] : []),
          ...(typeof receiptDetails?.blockNumber === "string" || typeof receiptDetails?.blockNumber === "number" ? [`Deposit block: ${receiptDetails.blockNumber}`] : []),
          ...(typeof receiptDetails?.gasUsed === "string" || typeof receiptDetails?.gasUsed === "number" ? [`Deposit gas used: ${receiptDetails.gasUsed}`] : []),
        ] : ["Existing Perps account balance verified; no new deposit or receipt."]),
        ...(setup.appName !== setup.affiliateId ? [`DEX name: ${setup.appName}`] : []), `Affiliate ID: ${setup.affiliateId}`,
        ...(setup.integrationMode ? [`Integration: ${setup.integrationMode === "ui" ? "Complete trading DEX" : "API integration"}`] : []),
        ...(setup.appUrl ? [`DEX URL: ${setup.appUrl}`] : []),
        `Network: ${chain.name} (${chain.id})`, `Owner wallet (unverified): ${setup.ownerWallet}`, `Revenue wallet: ${setup.revenueWallet}`,
        ...setup.ownerWallets.map(wallet => `Additional owner wallet (unverified): ${wallet}`),
        `Extra trading fee: ${formatBuilderFeePercent(setup.builderFeeTenthsBps)}%`,
        `Contact: ${setup.contact ?? "Not provided"}`,
      ].join("\n");
      return { submittedAt: new Date().toISOString(), text,
        ...(depositTxHash ? { attachment: { filename: `deposit-${depositTxHash}.json`, content: JSON.stringify({ setup: text, receipt: receiptDetails }, null, 2) } } : {}),
        record: { id: body.requestId, accessToken: body.accessToken, product: "perps" as const,
        ownerWallet: setup.ownerWallet, ownerWallets: setup.ownerWallets, partnerId: null, affiliateId: setup.affiliateId, details: { ...withoutContact(setup), ...(depositTxHash ? { depositTxHash, depositChainId: chain.id } : {}) } } };
    },
  });
}
