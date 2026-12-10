import { rememberAdminLink } from "./admin-access";
import { portalFetch } from "../../lib/telemetry/portal-fetch.js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

type Session = { email: string; expiresAt: number } | { email: null; nonce: string };
export const adminSessionKey = ["google-admin-session"] as const;

async function sessionRequest(action: "session" | "login" | "logout", credential?: string, signal?: AbortSignal) {
  const response = await portalFetch("/api/admin-requests", {
    method: "POST", credentials: "same-origin", cache: "no-store", signal,
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, credential }),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(typeof body?.error === "string" ? body.error : "Admin sign-in is unavailable. Try again.");
  return body;
}
export function useAdminSession() {
  const client = useQueryClient();
  const session = useQuery<Session>({
    queryKey: adminSessionKey,
    queryFn: async ({ signal }) => {
      const result: Session = await sessionRequest("session", undefined, signal);
      if (!signal.aborted) rememberAdminLink(result.email !== null ? result.expiresAt : null);
      return result;
    },
    refetchOnWindowFocus: false, retry: false, gcTime: 0,
  });
  const auth = useMutation({
    mutationKey: ["admin-session"],
    mutationFn: (credential: string | null) => credential ? sessionRequest("login", credential) : sessionRequest("logout"),
    onSuccess: async (result, credential) => {
      await client.cancelQueries({ queryKey: adminSessionKey });
      client.removeQueries({ queryKey: ["admin-workspaces"] });
      client.removeQueries({ queryKey: ["admin-deposits"] });
      rememberAdminLink(credential ? result.expiresAt : null);
      if (credential) client.setQueryData<Session>(adminSessionKey, { email: result.email, expiresAt: result.expiresAt });
      else await client.resetQueries({ queryKey: adminSessionKey });
    },
    onError: () => { void session.refetch(); },
    retry: false,
  });
  return { session, auth };
}
