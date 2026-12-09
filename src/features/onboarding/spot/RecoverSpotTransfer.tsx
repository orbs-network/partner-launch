import { useState } from "react";
import { isHash, type Hash } from "viem";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { userErrorMessage } from "@/lib/error-message";

export function RecoverSpotTransfer({ recover, checking }: { recover: (hash: Hash) => Promise<void>; checking: boolean }) {
  const [open, setOpen] = useState(false);
  const [hash, setHash] = useState("");
  const [error, setError] = useState("");
  return <Dialog open={open} onOpenChange={setOpen} dismissible={!checking}>
    <DialogTrigger asChild><Button type="button" variant="secondary">Check transaction</Button></DialogTrigger>
    <DialogContent>
      <DialogTitle>Check your Spot fee</DialogTitle>
      <DialogDescription>Enter the Arbitrum transaction hash from your wallet. If your wallet has no transaction, contact the team before paying again.</DialogDescription>
      <form className="grid gap-3" onSubmit={async event => {
        event.preventDefault();
        if (!isHash(hash) || checking) return;
        setError("");
        try { await recover(hash); setOpen(false); }
        catch (cause) { setError(userErrorMessage(cause, "Couldn’t check this transaction. Try again.")); }
      }}>
        <Label htmlFor="spot-transfer-hash">Transaction hash</Label>
        <Input id="spot-transfer-hash" value={hash} onChange={event => setHash(event.target.value.trim())} />
        {error && <p role="alert">{error}</p>}
        <Button type="submit" disabled={!isHash(hash) || checking}>Check transaction</Button>
      </form>
    </DialogContent>
  </Dialog>;
}
