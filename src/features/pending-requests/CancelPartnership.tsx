import type { Address } from "viem";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useMountedRef } from "@/hooks/useMountedRef";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useConfig, useSignMessage } from "wagmi";
import { getAccount } from "wagmi/actions";
import { walletRequestsOptions } from "./wallet-requests-query";
import { cancelSpotRequest } from "./cancel-spot";
import { spotCancelMessage } from "./spot-cancel-proof";
import { removeCancelledSpotRequest } from "./store";
import { useWalletRequests } from "./wallet-requests-context";
import type { SpotRequest } from "./request-record";
import { userErrorMessage } from "@/lib/error-message";

export function CancelPartnership({ request, disabled, onBusyChange, onCancelled }: {
  request: SpotRequest;
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
  onCancelled: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [confirmationName, setConfirmationName] = useState("");
  const inFlight = useRef(false);
  const delivery = useRef<{ address: Address; request: SpotRequest } | null>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  const mounted = useMountedRef();
  const { address } = useWalletRequests();
  const client = useQueryClient();
  const config = useConfig();
  const { signMessageAsync } = useSignMessage();
  useEffect(() => () => onBusyChange(false), [onBusyChange]);
  const removeWorkspace = useMutation({
    mutationKey: ["cancel-workspace"],
    networkMode: "always", retry: false,
    mutationFn: async ({ address, id }: { address: Address; id: string | number }) => {
      const assertCurrent = () => {
        if (!mounted.current || getAccount(config).address?.toLowerCase() !== address.toLowerCase())
          throw new Error("Reconnect the owner wallet and try cancelling again.");
      };
      assertCurrent();
      if (delivery.current?.address !== address) {
        const fields = { address, origin: window.location.origin, issuedAt: new Date().toISOString(), nonce: crypto.randomUUID(), requestId: request.id };
        toast.loading("Confirm cancellation in your wallet…", { id });
        const signature = await signMessageAsync({ account: address, message: spotCancelMessage(fields) }).catch(() => {
          throw new Error("Wallet confirmation didn’t finish. Your request was kept.");
        });
        assertCurrent();
        toast.loading("Cancelling Spot request…", { id });
        await cancelSpotRequest(request, { ...fields, signature });
        delivery.current = { address, request };
      }
      removeCancelledSpotRequest(delivery.current.request);
    },
  });
  const busy = removeWorkspace.isPending;
  async function cancel() {
    if (disabled || inFlight.current || !address || confirmationName !== request.appName) return;
    inFlight.current = true;
    onBusyChange(true);
    const id = toast.loading("Cancelling Spot request…");
    try {
      await removeWorkspace.mutateAsync({ address, id });
      const key = walletRequestsOptions(address).queryKey;
      await client.cancelQueries({ queryKey: key, exact: true });
      client.setQueryData(key, data => data && ({
        ...data, requests: data.requests.filter(row => row.id !== request.id),
      }));
      if (mounted.current) onCancelled();
      toast.success("Spot request cancelled", { id, description: `${request.appName} was removed from My workspaces.`, duration: 8000 });
    } catch (cause) {
      const message = userErrorMessage(cause instanceof Error && cause.name === "Error" ? cause : undefined, "Connection interrupted. Refresh My workspaces to check whether the workspace was removed.");
      toast.error(message, { id, duration: 30000 });
    } finally {
      inFlight.current = false;
      if (mounted.current) onBusyChange(false);
    }
  }
  return (
    <Dialog open={open} dismissible={!busy} onOpenChange={next => { if (!inFlight.current) { setOpen(next); setConfirmationName(""); } }}>
      <DialogTrigger asChild><Button type="button" variant="ghost" disabled={disabled || busy} size="sm" className="h-11 rounded-xl px-3 text-[13px] text-(--danger) hover:text-(--danger)">Cancel request</Button></DialogTrigger>
      <DialogContent showCloseButton={false} onOpenAutoFocus={event => { event.preventDefault(); keepRef.current?.focus({ preventScroll: true }); }}
        onEscapeKeyDown={event => { if (inFlight.current) event.preventDefault(); }} onPointerDownOutside={event => { if (inFlight.current) event.preventDefault(); }}>
        <DialogTitle>Cancel this Spot request?</DialogTitle>
        <DialogDescription className="space-y-3">
          <span className="block">Confirm with your owner wallet to notify the team and remove the pending <strong className="font-medium text-(--text) [overflow-wrap:anywhere]">{request.appName}</strong> request from My workspaces.</span>
        </DialogDescription>
        <div className="mt-5 grid gap-2">
          <label htmlFor="cancel-partnership-name" className="text-sm font-medium text-(--text)">Type <strong className="select-text break-all">{request.appName}</strong> to confirm</label>
          <Input id="cancel-partnership-name" value={confirmationName} onChange={event => setConfirmationName(event.target.value)} disabled={busy} autoComplete="off" spellCheck={false} />
        </div>
        <DialogFooter className="mt-6 [&_button]:min-h-11 [&_button]:min-w-0 [&_button]:whitespace-normal [&_button]:text-[13px] max-[480px]:[&_button]:flex-1">
          <Button ref={keepRef} type="button" variant="secondary" disabled={busy} onClick={() => { setOpen(false); setConfirmationName(""); }}>Keep request</Button>
          <Button type="button" variant="destructive" disabled={busy || confirmationName !== request.appName} aria-busy={busy} onClick={() => void cancel()}>Cancel request</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
