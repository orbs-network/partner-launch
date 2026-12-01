import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useWalletRequests } from "./wallet-requests-context";
import { useRegistryStatus } from "./useRegistryStatus";
import type { PerpsRequest } from "./request-record";

const dismissedInMemory = new Set<string>();

function RegistryReadyNotification({ request, paused, dismissalKey }: { request: PerpsRequest; paused: boolean; dismissalKey: string }) {
  const { ready, isError, isFetching, data } = useRegistryStatus(request);
  const notified = useRef(false);
  const dismissForStatus = useRef<(() => void) | null>(null);
  const toastId = dismissalKey;
  useEffect(() => {
    if (paused || !data || isError || isFetching) return;
    if (!ready) {
      if (notified.current) dismissForStatus.current?.();
      notified.current = false;
      return;
    }
    if (request.status === "ready") return;
    if (notified.current) return;
    if (dismissedInMemory.has(dismissalKey)) return;
    try { if (localStorage.getItem(dismissalKey) === "1") return; } catch { /* Fall back to this page session. */ }
    notified.current = true;
    let dismissedByStatus = false;
    dismissForStatus.current = () => { dismissedByStatus = true; toast.dismiss(toastId); };
    toast.success(`${request.appName} is ready!`, {
      id: toastId,
      description: "Perps trading is enabled on your requested networks. You can now add it to your DEX.",
      duration: Infinity,
      closeButton: true,
      dismissible: true,
      onDismiss: () => {
        if (dismissedByStatus) return;
        dismissedInMemory.add(dismissalKey);
        try { localStorage.setItem(dismissalKey, "1"); } catch { /* Keep the dismissal for this page session. */ }
      },
    });
  }, [ready, isError, isFetching, data, request, toastId, dismissalKey, paused]);
  return null;
}

export function RegistryReadyNotifications({ paused }: { paused: boolean }) {
  const { requests, address } = useWalletRequests();
  if (!address) return null;
  return requests.filter(request => request.kind === "perps").map(request =>
    {
      const key = `partner-portal-ready-dismissed-v1:${JSON.stringify([address.toLowerCase(), request.id, request.partnerId.toLowerCase(), [...request.chainIds].sort((a, b) => a - b)])}`;
      return <RegistryReadyNotification key={key} request={request} paused={paused} dismissalKey={key} />;
    });
}
