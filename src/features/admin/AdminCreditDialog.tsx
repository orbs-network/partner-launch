import { useRef, useState, type FormEvent } from "react";
import { ArrowLeftRight, Check, Plus, Rocket, X } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAccountModal, useConnectModal } from "@rainbow-me/rainbowkit";
import { useAccount, useConfig, useSignMessage } from "wagmi";
import { getAccount } from "wagmi/actions";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { userErrorMessage } from "@/lib/error-message";
import { useMountedRef } from "@/hooks/useMountedRef";
import { creditAddressError, maxCreditAddresses, type DepositProduct } from "./admin-deposit";
import { CREDIT_SIGNER, creditGrantMessage } from "./credit-authorization";
import { depositRequest } from "./deposit-request";

const initialRows = [{ id: 0, address: "" }];
const products = [
  { value: "spot", label: "Spot", Icon: ArrowLeftRight },
  { value: "perps", label: "Perps", Icon: Rocket },
] as const;

export function AdminCreditDialog({ email, onSaved }: { email: string; onSaved: () => void }) {
  const client = useQueryClient();
  const config = useConfig();
  const mounted = useMountedRef();
  const { address } = useAccount();
  const authorized = address?.toLowerCase() === CREDIT_SIGNER.toLowerCase();
  const { openConnectModal, connectModalOpen } = useConnectModal();
  const { openAccountModal, accountModalOpen } = useAccountModal();
  const { signMessageAsync, isPending: signing } = useSignMessage();
  const [open, setOpen] = useState(false);
  const [product, setProduct] = useState<DepositProduct>("perps");
  const [rows, setRows] = useState(initialRows);
  const [tried, setTried] = useState(false);
  const sequence = useRef(0);
  const busy = useRef(false);
  const focusRow = useRef<number | null>(null);
  const save = useMutation({
    mutationFn: async (addresses: string[]) => {
      if (!authorized || !address) throw new Error("Connect the authorized signing wallet.");
      const nonce = crypto.randomUUID(), issuedAt = Date.now();
      const message = creditGrantMessage({ product, addresses, email, origin: window.location.origin, nonce, issuedAt });
      const signature = await signMessageAsync({ account: address, message });
      if (!mounted.current || getAccount(config).address?.toLowerCase() !== CREDIT_SIGNER.toLowerCase()) {
        throw new Error("Reconnect the authorized wallet and sign the grant again.");
      }
      return depositRequest<{ added: number; existing: number }>(client, { action: "grantCredits", product, addresses, nonce, issuedAt, signature });
    },
    retry: false,
    onSuccess: ({ added, existing }) => {
      toast.success(`${added} ${added === 1 ? "credit" : "credits"} added.${existing ? ` Already recorded: ${existing}.` : ""}`);
      setOpen(false);
      onSaved();
    },
    onSettled: () => { busy.current = false; },
  });
  const addresses = rows.map(row => row.address);
  const errors = addresses.map((address, index) => creditAddressError(address, addresses.slice(0, index)));
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || !authorized) return;
    setTried(true);
    const invalid = errors.findIndex(Boolean);
    if (invalid >= 0) { document.getElementById("credit-wallet-" + rows[invalid].id)?.focus(); return; }
    busy.current = true;
    save.mutate(addresses.map(address => address.trim()));
  }
  function changeOpen(next: boolean) {
    if (busy.current) return;
    if (next) { setRows(initialRows); setProduct("perps"); setTried(false); save.reset(); }
    setOpen(next);
  }
  return <Dialog open={open && !connectModalOpen && !accountModalOpen} onOpenChange={changeOpen} dismissible={!save.isPending}>
    <DialogTrigger asChild><Button size="sm" className="min-h-11 rounded-xl px-4"><Plus size={16} aria-hidden="true" />Add</Button></DialogTrigger>
    <DialogContent showCloseButton={!save.isPending} className="border-0 md:max-h-[85dvh] md:w-[640px] md:overflow-y-auto md:p-8">
      <DialogTitle className="pr-10">Add payment credits</DialogTitle>
      <DialogDescription className="mt-2">Cover the setup payment for these wallets. Each wallet can use one credit per product.</DialogDescription>
      <form onSubmit={submit} noValidate className="mt-6 grid gap-5">
        <fieldset disabled={save.isPending} className="m-0 grid min-w-0 gap-5 border-0 p-0">
          <fieldset className="m-0 min-w-0 border-0 p-0">
            <legend className="mb-2 p-0 text-sm font-medium">Product</legend>
            <div className="grid grid-cols-2 gap-2">
              {products.map(({ value, label, Icon }) => <label key={value}
                className="group relative flex min-h-14 cursor-pointer items-center gap-2.5 rounded-xl bg-(--control-bg) px-3 text-sm font-semibold text-(--secondary-text) hover:bg-(--control-hover) has-checked:bg-(--primary-soft) has-checked:text-(--link) has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--focus-ring) sm:px-4">
                <input className="absolute inset-0 m-0 size-full cursor-pointer opacity-0" type="radio" name="credit-product" value={value}
                  checked={product === value} onChange={() => setProduct(value)} />
                <Icon size={19} aria-hidden="true" />
                {label}
                <span aria-hidden="true" className="ml-auto grid size-4 shrink-0 place-items-center rounded-full ring-1 ring-(--muted) ring-inset group-has-checked:bg-(--link) group-has-checked:text-(--surface) group-has-checked:ring-0">
                  {product === value && <Check size={12} strokeWidth={3} />}
                </span>
              </label>)}
            </div>
          </fieldset>
          {rows.map(({ id, address }, index) => <div key={id}>
            <label htmlFor={`credit-wallet-${id}`} className="mb-1.5 block text-sm font-medium">Wallet address {index + 1}</label>
            <div className="flex items-center gap-1"><Input id={`credit-wallet-${id}`} ref={node => {
              if (node && focusRow.current === id) { node.focus(); focusRow.current = null; }
            }} value={address} name={`wallet-${id}`} className="border-0 font-mono text-sm focus-visible:outline-2 focus-visible:outline-(--focus-ring) aria-invalid:outline-2 aria-invalid:outline-(--status-danger)" placeholder="0x…" autoComplete="off" spellCheck={false} autoCapitalize="none"
              aria-invalid={tried && !!errors[index]} aria-describedby={tried && errors[index] ? `credit-error-${id}` : undefined}
              onChange={event => setRows(rows.map(row => row.id === id ? { id, address: event.target.value } : row))} />
              {rows.length > 1 && <Button type="button" variant="ghost" size="sm" className="size-11" aria-label={`Remove wallet address ${index + 1}`}
                onClick={() => { focusRow.current = rows[index === 0 ? 1 : index - 1].id; setRows(rows.filter(row => row.id !== id)); }}><X size={16} /></Button>}
            </div>
            {tried && errors[index] && <p id={`credit-error-${id}`} className="mt-1 text-sm text-(--error-text)">{errors[index]}</p>}
          </div>)}
        </fieldset>
        {!authorized && <p className="text-sm text-(--muted)">Connect the authorized wallet to sign this grant. <span className="select-all font-mono [overflow-wrap:anywhere]">{CREDIT_SIGNER}</span></p>}
        {save.isError && <p role="alert" className="text-sm text-(--error-text)">{userErrorMessage(save.error, "Couldn’t save the credits. Try again.")}</p>}
        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <Button type="button" variant="secondary" size="sm" className="min-h-11 rounded-xl" disabled={save.isPending || rows.length >= maxCreditAddresses}
            onClick={() => { const id = ++sequence.current; focusRow.current = id; setRows([...rows, { id, address: "" }]); }}><Plus size={16} aria-hidden="true" />Add address</Button>
          {authorized
            ? <Button type="submit" size="sm" className="min-h-11 rounded-xl px-5" disabled={save.isPending}>{signing ? "Confirm in wallet…" : save.isPending ? "Saving credits…" : "Grant credits"}</Button>
            : <Button type="button" size="sm" className="min-h-11 rounded-xl px-5" onClick={address ? openAccountModal : openConnectModal}>{address ? "Change wallet" : "Connect wallet"}</Button>}
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}
