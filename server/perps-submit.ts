import { isPaymentCreditId } from "../src/features/onboarding/payment-credit.js";
import { claimPaymentCredit } from "./manual-payment-credits.js";
import { telegramCode, telegramLink, telegramText } from "./telegram-html.js";
import { createHmac } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { subpartnerNotification } from "./subpartner-notification.js";
import { preparePerpsRequest } from "../src/features/onboarding/perps-request.js";
import { formatBuilderFeePercent } from "../src/features/onboarding/builder-fee.js";
import { chainById, isSelectablePerpsChain } from "../src/config/supported-chains.js";
import { NotificationRequestError, setupNotificationHandler } from "./setup-notification.js";
import { isRecord } from "../src/features/onboarding/terms-policy.js";
import type { Pool } from "pg";

export function perpsSubmitHandler(request: IncomingMessage, response: ServerResponse, options: { database?: Pool } = {}): Promise<void> {
  return setupNotificationHandler(request, response, {
    database: options.database,
    unavailable: "Perps submission is not available yet. Your details are kept here; please try again later.",
    prepare(body) {
      const setup = preparePerpsRequest(body);
      if (!isRecord(body) || typeof body.requestId !== "string" || typeof body.accessToken !== "string" || !/^[a-f0-9]{64}$/i.test(body.accessToken) || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(body.requestId)) throw new Error("Check your submission and try again.");
      const { contact, ...workspaceDetails } = setup;
      const chain = chainById(setup.chainIds[0])!;
      if (setup.ownerWallets.length) throw new NotificationRequestError(400, "Additional owners require wallet verification.");
      if (setup.revenueWallet.toLowerCase() !== setup.ownerWallet.toLowerCase()) throw new NotificationRequestError(400, "Use your connected owner wallet as the revenue wallet.");
      const attemptFingerprint = createHmac("sha256", Buffer.from(body.accessToken, "hex")).update(contact ?? "").digest("hex");
      const depositTxHash = body.depositTxHash;
      if (depositTxHash !== undefined && (typeof depositTxHash !== "string" || !/^0x[0-9a-f]{64}$/i.test(depositTxHash))) throw new NotificationRequestError(400, "Enter a valid deposit transaction hash.");
      const credit = body.manualCreditId;
      if (credit !== undefined && (!isPaymentCreditId(credit) || depositTxHash !== undefined)) throw new NotificationRequestError(400, "Check the deposit credit and try again.");
      const text = [
        `<b>${telegramText(setup.appName)} · Perps workspace request</b>`,
        `DEX ID: ${telegramCode(setup.affiliateId)}`,
        `Network: ${telegramText(chain.name)} (${chain.id})`,
        ...(setup.integrationMode ? [`Integration: ${setup.integrationMode === "ui" ? "Complete trading DEX" : "API integration"}`] : []),
        ...(setup.appUrl ? [`Website: ${telegramLink(setup.appUrl, new URL(setup.appUrl).host)}`] : []),
        ...(contact ? [`Contact: ${telegramText(contact)}`] : []),
        "",
        "<b>Fees and ownership</b>",
        `Extra trading fee: ${formatBuilderFeePercent(setup.builderFeeTenthsBps)}%`,
        `Owner and revenue wallet: ${telegramCode(setup.ownerWallet)}`,
      ].join("\n");
      return { submittedAt: new Date().toISOString(), text,
        record: { id: body.requestId, accessToken: body.accessToken, product: "perps" as const,
        ownerWallet: setup.ownerWallet, ownerWallets: setup.ownerWallets, partnerId: null, affiliateId: setup.affiliateId, details: { ...workspaceDetails, unsignedSubmission: true, attemptFingerprint, ...(credit ? { manualCreditId: credit } : {}), ...(depositTxHash ? { reportedDepositTxHash: depositTxHash.toLowerCase(), depositChainId: chain.id } : {}) } } };
    },
    async verifyNewRequest(record, transaction, body, summary) {
      const chainId = (record.details.chainIds as number[])[0];
      if (!isSelectablePerpsChain(chainId)) throw new NotificationRequestError(400, "Choose Arbitrum One for your Perps setup.");
      if (!isRecord(body) || typeof body.registration !== "string") throw new NotificationRequestError(400, "Sign the Dex ID request in your wallet.");
      const owner = record.ownerWallet!;
      const credit = record.details.manualCreditId;
      if (isPaymentCreditId(credit)) await claimPaymentCredit(transaction, "perps", owner, chainId, credit, record.id);
      const { html, proof } = await subpartnerNotification(body.registration, record.details.appUrl || body.registrationSite, {
        ownerWallet: owner, affiliateId: record.affiliateId!, builderFeeTenthsBps: record.details.builderFeeTenthsBps as number,
        websiteUrl: record.details.integrationMode !== "api" && typeof record.details.appUrl === "string" ? record.details.appUrl : undefined,
      }, { summaryHtml: credit ? summary + "\n\n<b>Manual deposit credit applied</b>" : summary });
      await transaction.query(
        "UPDATE workspaces SET verified_funding = $3, dex_registration_proof = $2::jsonb WHERE id = $1",
        [record.id, JSON.stringify(proof), credit ? "manual_credit" : null],
      );
      return { html };
    },
  });
}
