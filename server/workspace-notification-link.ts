import { adminWorkspacePath } from "../src/features/admin/admin-workspace.js";

export function workspaceNotificationLink(id: string) {
  const url = new URL(adminWorkspacePath(id), "https://launch.orbs.network");
  return { inline_keyboard: [[{ text: "Open workspace", url: url.href }]] };
}
