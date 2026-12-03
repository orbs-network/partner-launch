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
import { postAsWallet } from "./workspace-auth";
import { useWalletRequests } from "./wallet-requests-context";
import type { PendingRequest } from "./request-record";

export function CancelPartnership({ request, onBusyChange, onCancelled }: {
  request: PendingRequest;
  onBusyChange: (busy: boolean) => void;
  onCancelled: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [confirmationName, setConfirmationName] = useState("");
  const inFlight = useRef(false);
  const keepRef = useRef<HTMLButtonElement>(null);
  const mounted = useMountedRef();
  const { refresh, address } = useWalletRequests();
  const client = useQueryClient();
  const config = useConfig();
  const { signMessageAsync } = useSignMessage();
  useEffect(() => () => onBusyChange(false), [onBusyChange]);
  const removeWorkspace = useMutation({
    networkMode: "always", retry: false,
    mutationFn: async ({ address, confirmationName, id }: { address: Address; confirmationName: string; id: string | number }) => {
      const assertCurrent = () => {
        if (!mounted.current || getAccount(config).address?.toLowerCase() !== address.toLowerCase())
          throw new Error("Reconnect the owner wallet and try cancelling again.");
      };
      const response = await postAsWallet("/api/cancel-partnership", { requestId: request.id, product: request.kind, confirmationName }, address,
        async args => {
          toast.loading("Confirm ownership in your wallet…", { id });
          let signature;
          try {
            signature = await signMessageAsync(args);
          } catch {
            throw new Error("Wallet verification didn’t finish. Your workspace was kept.");
          }
          assertCurrent();
          toast.loading("Cancelling partnership…", { id });
          return signature;
        }, assertCurrent);
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.delivered !== true) {
        throw new Error(result?.error ?? `The portal couldn’t confirm removal (HTTP ${response.status}). Refresh My workspaces before retrying.`);
      }
    },
  });
  const busy = removeWorkspace.isPending;
  async function cancel() {
    if (inFlight.current || !address || confirmationName !== request.appName) return;
    inFlight.current = true;
    setOpen(false);
    onBusyChange(true);
    const id = toast.loading("Cancelling partnership…", { duration: 30000 });
    try {
      await removeWorkspace.mutateAsync({ address, confirmationName, id });
      const key = walletRequestsOptions(address).queryKey;
      await client.cancelQueries({ queryKey: key, exact: true });
      if (mounted.current) onCancelled();
      client.setQueryData(key, data => data && ({
        requests: data.requests.filter(row => row.id !== request.id),
        perpsIds: data.perpsIds.filter(id => id !== request.id),
      }));
      refresh();
      toast.success("Partnership cancelled", { id, description: `${request.appName} was removed from My workspaces.`, duration: 30000 });
    } catch (cause) {
      refresh();
      const message = cause instanceof Error && cause.name === "Error" ? cause.message : "Connection interrupted. Refresh My workspaces to check whether the workspace was removed.";
      toast.error(message, { id, duration: 30000 });
    } finally {
      inFlight.current = false;
      if (mounted.current) onBusyChange(false);
    }
  }
  return (
    <Dialog open={open} dismissible={!busy} onOpenChange={next => { if (!inFlight.current) { setOpen(next); setConfirmationName(""); } }}>
      <DialogTrigger asChild><Button type="button" variant="ghost" disabled={busy} size="sm" className="h-11 rounded-xl px-3 text-xs text-(--danger) hover:text-(--danger)">Cancel partnership</Button></DialogTrigger>
      <DialogContent showCloseButton={false} onOpenAutoFocus={event => { event.preventDefault(); keepRef.current?.focus({ preventScroll: true }); }}
        onEscapeKeyDown={event => { if (inFlight.current) event.preventDefault(); }} onPointerDownOutside={event => { if (inFlight.current) event.preventDefault(); }}>
        <DialogTitle>Cancel this partnership?</DialogTitle>
        <DialogDescription className="space-y-3">
          <span className="block">This permanently removes <strong className="font-medium text-(--text) [overflow-wrap:anywhere]">{request.appName}</strong> and its saved {request.kind === "spot" ? "Spot" : "Perps"} workspace details from the Partner Portal. The team will be notified. This cannot be undone.</span>
          <span className="block">Your DEX and live trading are not automatically disabled. You may need to confirm ownership in your wallet.</span>
        </DialogDescription>
        <div className="mt-5 grid gap-2">
          <label htmlFor="cancel-partnership-name" className="text-sm font-medium text-(--text)">Type <strong className="select-text break-all">{request.appName}</strong> to confirm</label>
          <Input id="cancel-partnership-name" value={confirmationName} onChange={event => setConfirmationName(event.target.value)} disabled={busy} autoComplete="off" spellCheck={false} />
        </div>
        <DialogFooter className="mt-6 [&_button]:min-h-11 [&_button]:min-w-0 [&_button]:whitespace-normal [&_button]:text-[13px] max-[480px]:[&_button]:flex-1">
          <Button ref={keepRef} type="button" variant="secondary" disabled={busy} onClick={() => { setOpen(false); setConfirmationName(""); }}>Keep workspace</Button>
          <Button type="button" variant="destructive" disabled={busy || confirmationName !== request.appName} aria-busy={busy} onClick={() => void cancel()}>Cancel partnership</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
