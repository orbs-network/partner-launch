import { useEffect, useState } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { isHash, type Address, type Hash } from "viem";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { readDepositStatus } from "../perps-deposit-status";
import { userErrorMessage } from "@/lib/error-message";

export function RecoverDepositDialog({ chainId, payer, disabled, onRecover }: {
  chainId: number; payer: Address; disabled: boolean; onRecover: (hash: Hash) => void;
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
  const recovered = lookup.data?.hasDeposited ? lookup.data.verifiedHash : undefined;
  useEffect(() => {
    if (open && recovered) onRecover(recovered);
  }, [open, recovered, onRecover]);
  return <Dialog open={open && !recovered} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button type="button" variant="secondary" className="w-full rounded-xl" disabled={disabled}>Recover deposit</Button></DialogTrigger>
    <DialogContent>
      <DialogTitle>Recover deposit</DialogTitle>
      <DialogDescription>Enter the successful deposit hash from your wallet or explorer, including a replacement transaction.</DialogDescription>
      <form className="grid gap-3" onSubmit={event => {
        event.preventDefault();
        if (!isHash(input)) return;
        if (hash === input) void lookup.refetch();
        else setHash(input);
      }}>
        <Label htmlFor="recovery-hash">Deposit transaction hash</Label>
        <Input id="recovery-hash" value={input} onChange={event => setInput(event.target.value.trim())} />
        {lookup.isError && <p role="alert">{userErrorMessage(lookup.error, "Couldn’t check this transaction. Try again.")}</p>}
        {lookup.data?.invalidHash && <p role="alert">This transaction does not match your deposit.</p>}
        {lookup.data?.pendingHash && <p role="status">Waiting for the transaction to confirm.</p>}
        <Button type="submit" disabled={!isHash(input) || lookup.isFetching}>Recover deposit</Button>
      </form>
    </DialogContent>
  </Dialog>;
}
