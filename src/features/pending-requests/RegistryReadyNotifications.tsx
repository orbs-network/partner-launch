import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useWalletRequests } from "./wallet-requests-context";
import { useRegistryStatus } from "./useRegistryStatus";
import type { PerpsRequest } from "./request-record";

function RegistryReadyNotification({ request, paused }: { request: PerpsRequest; paused: boolean }) {
  const { ready, isError, isFetching, data } = useRegistryStatus(request);
  const notified = useRef(false);
  const toastId = `perps-ready:${request.id}`;
  useEffect(() => {
    if (paused || !data || isError || isFetching) return;
    if (!ready) {
      if (notified.current) toast.dismiss(toastId);
      notified.current = false;
      return;
    }
    if (request.status === "ready") return;
    if (notified.current) return;
    notified.current = true;
    toast.success(`${request.appName} is ready!`, {
      id: toastId,
      description: "Perps trading is enabled on your requested networks. You can now add it to your DEX.",
      duration: Infinity,
      closeButton: true,
      dismissible: true,
    });
  }, [ready, isError, isFetching, data, request, toastId, paused]);
  return null;
}

export function RegistryReadyNotifications({ paused }: { paused: boolean }) {
  const { requests } = useWalletRequests();
  return requests.filter(request => request.kind === "perps").map(request =>
    <RegistryReadyNotification key={request.id} request={request} paused={paused} />);
}
