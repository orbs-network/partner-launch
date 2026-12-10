import { workspaceNotificationLink } from "./workspace-notification-link.js";

export class WorkspaceNotificationRejected extends Error {}

export async function sendWorkspaceUpdate(text: string, id: string) {
  const token = process.env.SPOT_TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.SPOT_TELEGRAM_CHAT_ID?.trim();
  if (!token || !/^\d+:[A-Za-z0-9_-]+$/.test(token) || !chatId || !/^-?[1-9]\d*$/.test(chatId)) throw new WorkspaceNotificationRejected("Workspace notifications unavailable.");
  const upstream = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST", headers: { "Content-Type": "application/json" }, redirect: "error", signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({ chat_id: chatId, reply_markup: workspaceNotificationLink(id), link_preview_options: { is_disabled: true }, text }),
  });
  const sent = await upstream.json();
  if (upstream.status >= 400 && upstream.status < 500 && sent?.ok === false) throw new WorkspaceNotificationRejected("Workspace notification rejected.");
  if (!upstream.ok || sent?.ok !== true || !Number.isSafeInteger(sent.result?.message_id) || sent.result.message_id <= 0) throw new Error("Workspace notification delivery failed.");
}
