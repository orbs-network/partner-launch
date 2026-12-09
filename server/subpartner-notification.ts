import { verifyTypedData, type Address, type Hex } from "viem";
import { registrationTypedData, SUBPARTNER_CHAIN_ID, subpartnerIdPattern, SUBPARTNER_LANE, SUBPARTNER_WINDOW_MS } from "../src/features/onboarding/subpartner-registration.js";
import { isRecord } from "../src/features/onboarding/terms-policy.js";
import { validateDexUrl } from "../src/lib/dex-url.js";
import { resolvePerpsDepositTarget } from "./perps-deposit-target.js";
import { NotificationRequestError } from "./setup-notification.js";
import { websiteCorsTask } from "./workspace-website-task.js";

import { telegramCode, telegramText } from "./telegram-html.js";

const utc = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace("T", " ") + " UTC";

export async function subpartnerNotification(body: unknown, site: unknown, setup: {
  ownerWallet: string; affiliateId: string; builderFeeTenthsBps: number; contact?: string; websiteUrl?: string;
}, workspace?: { registered: boolean; summaryHtml: string }) {
  if (site !== undefined && (typeof site !== "string" || validateDexUrl(site)))
    throw new NotificationRequestError(400, "The supplied site URL is invalid.");
  const origin = site?.trim() ? new URL(site).origin : undefined;
  if (typeof body !== "string") throw new NotificationRequestError(400, "Sign a new Dex ID request.");
  let data: unknown;
  try { data = JSON.parse(body); } catch { throw new NotificationRequestError(400, "Send a valid signed registration body."); }
  if (!isRecord(data) || typeof data.user !== "string" || data.user.toLowerCase() !== setup.ownerWallet.toLowerCase() ||
    data.partnerId !== "global" || typeof data.code !== "string" || data.code !== setup.affiliateId ||
    (!workspace?.registered && !subpartnerIdPattern.test(data.code)) ||
    typeof data.feeTenthsBps !== "number" || data.feeTenthsBps !== setup.builderFeeTenthsBps ||
    !Number.isInteger(data.feeTenthsBps) || data.feeTenthsBps < 0 || data.feeTenthsBps > 100 ||
    typeof data.timestamp !== "number" || !Number.isSafeInteger(data.timestamp) ||
    typeof data.signature !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(data.signature))
    throw new NotificationRequestError(400, "The signed Dex ID details do not match your setup. Sign again.");
  const { code, feeTenthsBps, timestamp, signature } = data;
  const values = { user: data.user as Address, partnerId: data.partnerId, code, feeTenthsBps, timestamp };
  if (JSON.stringify({ ...values, signature }) !== body)
    throw new NotificationRequestError(400, "Send the original signed registration body.");
  const age = Date.now() - timestamp;
  if (age < -60_000 || age >= SUBPARTNER_WINDOW_MS)
    throw new NotificationRequestError(409, "The registration timestamp is outside the signing window. Sign again.");
  const target = await resolvePerpsDepositTarget(SUBPARTNER_CHAIN_ID).catch(() => { throw new NotificationRequestError(503, "Could not verify the signing configuration. Try again."); });
  const config = { chainId: target.chainId, contractAddress: target.rollup };
  const typedData = registrationTypedData(config, values);
  if (!await verifyTypedData({ address: values.user, ...typedData, signature: signature as Hex }).catch(() => false))
    throw new NotificationRequestError(403, "The Dex ID signature could not be verified. Sign again.");
  const heading = workspace?.summaryHtml ?? [
    "<b>Perps DEX ID request</b>", `DEX ID: ${telegramCode(code)}`, `Wallet: ${telegramCode(values.user)}`,
    `Fee: ${feeTenthsBps / 10} bps`, ...(setup.contact ? [`Contact: ${telegramText(setup.contact)}`] : []),
  ].join("\n");
  const task = setup.websiteUrl && websiteCorsTask(setup.websiteUrl);
  const notificationHtml = [
    heading,
    ...(task ? ["", `<b>Website access</b>\n${telegramText(task)}`] : []),
    "",
    `<b>${workspace?.registered ? "Existing DEX ID" : "New DEX ID"} · Signed registration</b>`,
    `Lane: ${telegramCode(SUBPARTNER_LANE)}`,
    ...(origin && !setup.websiteUrl ? [`Site: ${telegramText(origin)}`] : []),
    `Signed: ${utc(timestamp)}`,
    "Open the workspace for the latest signature if the owner renews it.",
    `Submit before: <b>${utc(timestamp + SUBPARTNER_WINDOW_MS)}</b>`,
    `<pre><code class="language-json">${telegramText(body)}</code></pre>`,
  ].join("\n");
  // Use the validated wire numbers for JSON storage. The signing helper uses bigint.
  return { html: notificationHtml, proof: { ...typedData, message: values, signature } };
}
