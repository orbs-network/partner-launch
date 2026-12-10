import { telegramCode, telegramLink, telegramText } from "./telegram-html.js";
import { createHmac } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { subpartnerNotification } from "./subpartner-notification.js";
import { InvalidDepositTransaction, PerpsDepositPending } from "./perps-deposit-errors.js";
import { recordPerpsDeposit, verifiedPerpsFunding, verifiedDepositSummary } from "./perps-verified-funding.js";
import type { Address, Hash } from "viem";
import { existingReferralMessage } from "../src/features/onboarding/affiliate-id.js";
import { blocksPerpsWorkspace } from "../src/features/onboarding/perps-referral-policy.js";
import { preparePerpsRequest } from "../src/features/onboarding/perps-request.js";
import { formatBuilderFeePercent } from "../src/features/onboarding/builder-fee.js";
import { chainById, isSelectablePerpsChain } from "../src/config/supported-chains.js";
import { NotificationRequestError, setupNotificationHandler } from "./setup-notification.js";
import { isRecord } from "../src/features/onboarding/terms-policy.js";
import { submissionReferralStatus } from "./referral-registry.js";
import type { Pool } from "pg";

export function perpsSubmitHandler(request: IncomingMessage, response: ServerResponse, options: { database?: Pool; referralStatus?: typeof submissionReferralStatus; fundingStatus?: typeof verifiedPerpsFunding; recordDeposit?: typeof recordPerpsDeposit } = {}): Promise<void> {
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
        ownerWallet: setup.ownerWallet, ownerWallets: setup.ownerWallets, partnerId: null, affiliateId: setup.affiliateId, details: { ...workspaceDetails, unsignedSubmission: true, attemptFingerprint, ...(depositTxHash ? { reportedDepositTxHash: depositTxHash.toLowerCase(), depositChainId: chain.id } : {}) } } };
    },
    async verifyNewRequest(record, transaction, body, summary) {
      const chainId = (record.details.chainIds as number[])[0];
      if (!isSelectablePerpsChain(chainId)) throw new NotificationRequestError(400, "Choose Arbitrum One for your Perps setup.");
      if (!isRecord(body) || typeof body.registration !== "string") throw new NotificationRequestError(400, "Sign the Dex ID request in your wallet.");
      const owner = record.ownerWallet as Address;
      let affiliate: Awaited<ReturnType<typeof submissionReferralStatus>>;
      try { affiliate = await (options.referralStatus ?? submissionReferralStatus)(record.affiliateId!, chainId, owner); }
      catch { throw new NotificationRequestError(503, "The Perps registry is unavailable. Your setup is saved here. Retry submission shortly."); }
      const ownedCode = affiliate.otherCode ?? (affiliate.registered && affiliate.creatorAddress?.toLowerCase() === owner.toLowerCase() ? record.affiliateId : undefined);
      if (blocksPerpsWorkspace(ownedCode, process.env.NODE_ENV === "development" && !process.env.VERCEL &&
        ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(request.socket.remoteAddress ?? "")
        ? new URL(request.url ?? "/", "http://localhost").search : "")) throw new NotificationRequestError(409, existingReferralMessage);
      if (affiliate.otherCode) throw new NotificationRequestError(409, "This wallet already owns a different Dex ID.");
      if (affiliate.registered && affiliate.creatorAddress?.toLowerCase() !== owner.toLowerCase()) throw new NotificationRequestError(403, "This wallet does not own the Dex ID.");
      const depositHash = record.details.reportedDepositTxHash as Hash | undefined;
      try {
        const stored = depositHash ? undefined : await (options.fundingStatus ?? verifiedPerpsFunding)(transaction, chainId, owner);
        const hash = depositHash ?? stored?.verifiedHash;
        if (hash) {
          await (options.recordDeposit ?? recordPerpsDeposit)(transaction, chainId, owner, hash, true);
        } else {
          throw new NotificationRequestError(409, "Complete your trading account deposit before submitting.");
        }
      } catch (error) {
        if (error instanceof NotificationRequestError) throw error;
        if (error instanceof InvalidDepositTransaction || error instanceof PerpsDepositPending) throw new NotificationRequestError(409, error.message);
        throw new NotificationRequestError(503, "Couldn’t read your deposit receipt. Try submitting your setup again.");
      }
      const explorer = chainById(chainId)!.blockExplorers.default.url;
      const deposit = await verifiedDepositSummary(transaction, chainId, owner, explorer, depositHash);
      const { html, proof } = await subpartnerNotification(body.registration, record.details.appUrl || body.registrationSite, {
        ownerWallet: owner, affiliateId: record.affiliateId!, builderFeeTenthsBps: record.details.builderFeeTenthsBps as number,
        websiteUrl: record.details.integrationMode !== "api" && typeof record.details.appUrl === "string" ? record.details.appUrl : undefined,
      }, { registered: affiliate.registered, summaryHtml: `${summary}\n\n${deposit ?? "<b>Deposit verified</b>"}` });
      await transaction.query(
        "UPDATE workspaces SET verified_funding = 'deposit', dex_registration_proof = $2::jsonb WHERE id = $1",
        [record.id, JSON.stringify(proof)],
      );
      return { html };
    },
  });
}
