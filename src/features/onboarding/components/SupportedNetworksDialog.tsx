import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
type Network = { id: number; name: string; logo: string };

export function NetworkList({ networks }: { networks: readonly Network[] }) {
  return <ul className="m-0 grid list-none grid-cols-2 gap-x-3 gap-y-1 p-0 min-[560px]:grid-cols-3 lg:grid-cols-4">
    {networks.map(chain => <li key={chain.id} className="flex min-w-0 items-center gap-2 py-2">
      <img src={chain.logo} width={24} height={24} alt="" loading="lazy" className="size-6 shrink-0 rounded-full bg-white object-contain" />
      <span className="min-w-0 text-xs leading-[1.6] text-(--secondary-text)">{chain.name}</span>
    </li>)}
  </ul>;
}

export function SupportedNetworksDialog({ product, networks, label, compact = false, disabled = false }: {
  product: "Spot" | "Perps";
  networks: readonly Network[];
  label: string;
  compact?: boolean;
  disabled?: boolean;
}) {
  return <Dialog>
    <DialogTrigger asChild><Button type="button" disabled={disabled} variant="link" size="sm" className={`flex min-h-11 items-start justify-start px-0 pt-1 ${compact ? "text-xs" : "text-sm"}`}>{label}</Button></DialogTrigger>
    <DialogContent className="max-h-[calc(100dvh-32px)] w-[580px] max-w-[calc(100vw-32px)] overflow-y-auto">
      <DialogTitle className="pr-10 text-xl font-semibold">Supported {product} networks</DialogTitle>
      <DialogDescription className="sr-only">Available networks for {product} trading.</DialogDescription>
      <div className="mt-4"><NetworkList networks={networks} /></div>
      <p className="mt-3 text-sm text-(--secondary-text)">
        Need another chain?{" "}
        <a className="inline-flex min-h-11 items-center text-(--link) hover:underline" href="https://t.me/shawnOD" target="_blank" rel="noreferrer">Contact us</a>
      </p>
    </DialogContent>
  </Dialog>;
}
