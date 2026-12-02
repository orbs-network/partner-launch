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
      if (typeof body.depositTxHash !== "string" || !/^0x[0-9a-f]{64}$/i.test(body.depositTxHash)) throw new NotificationRequestError(400, "A confirmed deposit receipt is required before submitting your setup.");
      const depositTxHash = body.depositTxHash.toLowerCase() as Hash;
      const chain = chainById(setup.chainIds[0])!;
      let receipt: string;
      try { receipt = await (options.verifyReceipt ?? verifyPerpsDepositReceipt)(chain.id, setup.ownerWallet as Address, depositTxHash); if (!receipt) throw new Error("Missing receipt"); }
      catch { throw new NotificationRequestError(503, "The deposit receipt could not be verified. Check your transaction and try again."); }
      const text = [
        "New Perps setup request", `DEX name: ${setup.appName}`, `Affiliate ID: ${setup.affiliateId}`,
        ...(setup.integrationMode ? [`Integration: ${setup.integrationMode === "ui" ? "Complete trading DEX" : "API integration"}`] : []),
        ...(setup.appUrl ? [`DEX URL: ${setup.appUrl}`] : []),
        `Network: ${chain.name} (${chain.id})`, `Owner wallet (unverified): ${setup.ownerWallet}`, `Revenue wallet: ${setup.revenueWallet}`,
        ...setup.ownerWallets.map(wallet => `Additional owner wallet (unverified): ${wallet}`),
        `Extra trading fee: ${formatBuilderFeePercent(setup.builderFeeTenthsBps)}%`,
        `Deposit transaction: ${depositTxHash}`,
        `Contact: ${setup.contact ?? "Not provided"}`,
      ].join("\n");
      return { submittedAt: new Date().toISOString(), text,
        attachment: { filename: `deposit-${depositTxHash}.json`, content: JSON.stringify({ setup: text, receipt: JSON.parse(receipt) }, null, 2) },
        record: { id: body.requestId, accessToken: body.accessToken, product: "perps" as const,
        ownerWallet: setup.ownerWallet, ownerWallets: setup.ownerWallets, partnerId: null, affiliateId: setup.affiliateId, details: { ...withoutContact(setup), depositTxHash, depositChainId: chain.id } } };
    },
  });
}
