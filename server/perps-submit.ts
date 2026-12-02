import type { IncomingMessage, ServerResponse } from "node:http";
import { preparePerpsRequest } from "../src/features/onboarding/perps-request.js";
import { formatBuilderFeePercent } from "../src/features/onboarding/builder-fee.js";
import { chainById } from "../src/config/supported-chains.js";
import { NotificationRequestError, setupNotificationHandler } from "./setup-notification.js";
import { isRecord } from "../src/features/onboarding/terms-policy.js";
import { verifyPerpsDepositReceipt } from "./perps-deposit-receipt.js";
import type { Address, Hash } from "viem";
import type { Pool } from "pg";

/** Contact goes only to the team's Telegram message; it is never stored. */
function withoutContact<T extends { contact?: string }>(setup: T): Omit<T, "contact"> {
  const details: Partial<T> = { ...setup };
  delete details.contact;
  return details as Omit<T, "contact">;
}

export function perpsSubmitHandler(request: IncomingMessage, response: ServerResponse, options: { database?: Pool; verifyReceipt?: typeof verifyPerpsDepositReceipt } = {}): Promise<void> {
  return setupNotificationHandler(request, response, {
    database: options.database,
    unavailable: "Perps submission is not available yet. Your details are kept here; please try again later.",
    async prepare(body) {
      const setup = preparePerpsRequest(body);
      if (!isRecord(body) || typeof body.requestId !== "string" || typeof body.accessToken !== "string") throw new Error("Check your submission and try again.");
      const chain = chainById(setup.chainIds[0])!;
      if (body.depositTxHash !== undefined && (typeof body.depositTxHash !== "string" || !/^0x[0-9a-f]{64}$/i.test(body.depositTxHash))) throw new NotificationRequestError(400, "Enter a valid deposit transaction.");
      const depositTxHash = typeof body.depositTxHash === "string" && /^0x[0-9a-f]{64}$/i.test(body.depositTxHash) ? body.depositTxHash.toLowerCase() as Hash : undefined;
      let receiptDetails: Record<string, unknown> | undefined;
      if (depositTxHash) {
        try {
          const receipt = await (options.verifyReceipt ?? verifyPerpsDepositReceipt)(chain.id, setup.ownerWallet as Address, depositTxHash);
          const parsed: unknown = JSON.parse(receipt);
          if (!isRecord(parsed)) throw new Error("Invalid receipt");
          receiptDetails = parsed;
        } catch { throw new NotificationRequestError(503, "The deposit receipt could not be verified. Check your transaction and try again."); }
      } else throw new NotificationRequestError(400, "A confirmed deposit receipt is required before submitting your setup.");
      const text = [
        "New Perps setup request",
        ...[
          `Deposit transaction: ${depositTxHash}`,
          `Deposit explorer: ${chain.blockExplorers.default.url.replace(/\/$/, "")}/tx/${depositTxHash}`,
          ...(typeof receiptDetails?.status === "string" ? [`Deposit status: ${receiptDetails.status}`] : []),
          ...(typeof receiptDetails?.blockNumber === "string" || typeof receiptDetails?.blockNumber === "number" ? [`Deposit block: ${receiptDetails.blockNumber}`] : []),
          ...(typeof receiptDetails?.gasUsed === "string" || typeof receiptDetails?.gasUsed === "number" ? [`Deposit gas used: ${receiptDetails.gasUsed}`] : []),
        ],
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
