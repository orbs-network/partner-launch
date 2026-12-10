import type { QueryClient } from "@tanstack/react-query";
import { portalFetch } from "@/lib/telemetry/portal-fetch";
import { adminSessionKey } from "./useAdminSession";

export async function depositRequest<T>(client: QueryClient, body: object, signal?: AbortSignal): Promise<T> {
  const response = await portalFetch("/api/admin-requests", { method: "POST", signal, headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body) });
  if (response.status === 401) void client.resetQueries({ queryKey: adminSessionKey });
  const result = await response.json();
  if (!response.ok) throw new Error(result?.error ?? "Couldn’t access deposits. Try again.");
  return result;
}
