import { toast } from "sonner";

/** Local sign-out is immediate; report failures to revoke server-side sessions. */
export function revokeServerSessions(): void {
  void fetch("/api/session-logout", { method: "POST", keepalive: true, signal: AbortSignal.timeout(15_000) })
    .then(response => { if (!response.ok) throw new Error("Session revocation failed"); })
    .catch(() => toast.error("Couldn’t revoke the server session. Reconnect and try signing out again."));
}
