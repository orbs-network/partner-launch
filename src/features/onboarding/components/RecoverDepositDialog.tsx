import { useEffect, useState } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { isHash, type Address, type Hash } from "viem";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { readDepositStatus } from "../perps-deposit-status";

export function RecoverDepositDialog({ chainId, payer, disabled, onRecover }: {
  chainId: number; payer: Address; disabled: boolean; onRecover: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [hash, setHash] = useState<Hash>();
  const lookup = useQuery({
    queryKey: ["recover-perps-deposit", chainId, payer, hash],
    queryFn: hash ? ({ signal }) => readDepositStatus(chainId, payer, hash, signal) : skipToken,
    enabled: open && !!hash,
    retry: false,
    refetchInterval: query => query.state.data?.pendingHash && !query.state.error ? 5000 : false,
  });
  const recovered = lookup.data?.hasDeposited;
  useEffect(() => {
    if (recovered) onRecover();
  }, [recovered, onRecover]);
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button type="button" className="ml-auto" disabled={disabled}>Recover deposit</Button></DialogTrigger>
    <DialogContent>
      <DialogTitle>Recover deposit</DialogTitle>
      <DialogDescription>The portal didn’t receive the transaction hash. Find the deposit in your wallet activity.</DialogDescription>
      <form className="grid gap-3" onSubmit={event => {
        event.preventDefault();
        if (!isHash(input)) return;
        if (hash === input) void lookup.refetch();
        else setHash(input);
      }}>
        <Label htmlFor="recovery-hash">Deposit transaction hash</Label>
        <Input id="recovery-hash" value={input} onChange={event => setInput(event.target.value.trim())} />
        {lookup.isError && <p role="alert">Couldn’t check the deposit. Try again.</p>}
        {lookup.data?.invalidHash && <p role="alert">This transaction does not match your deposit.</p>}
        {lookup.data?.pendingHash && <p role="status">Waiting for the transaction to confirm.</p>}
        <Button type="submit" disabled={!isHash(input) || lookup.isFetching}>Recover deposit</Button>
      </form>
    </DialogContent>
  </Dialog>;
}
