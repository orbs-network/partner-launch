import { Button } from "@/components/ui/button";
import { SUPPORT_GROUP_URL } from "@/config/links";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
type Network = { id: number; name: string; logo?: string; comingSoon?: boolean };

export function NetworkList({ networks }: { networks: readonly Network[] }) {
  return <ul className="m-0 grid list-none grid-cols-2 gap-x-3 gap-y-1 p-0 min-[560px]:grid-cols-3 lg:grid-cols-4">
    {networks.map(chain => <li key={chain.id} className={cn("flex min-w-0 items-center gap-2 py-2 text-(--secondary-text)", chain.comingSoon && "opacity-65")}>
      {chain.logo ? <img src={chain.logo} width={24} height={24} alt="" loading="lazy" className="size-6 shrink-0 rounded-full bg-white object-contain" /> : <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-(--primary-soft) text-[10px] font-semibold text-(--link)">{chain.name.slice(0, 1)}</span>}
      <span className="min-w-0 text-xs leading-[1.6]">{chain.name}
        {chain.comingSoon && <span className="block text-[13px]">Coming soon</span>}
      </span>
    </li>)}
  </ul>;
}

export function SupportedNetworksDialog({ product, networks, label, compact = false, disabled = false, title, description }: {
  product: "Spot" | "Perps";
  networks: readonly Network[];
  label: string;
  compact?: boolean;
  disabled?: boolean;
  title?: string;
  description?: string;
}) {
  return <Dialog>
    <DialogTrigger asChild><Button type="button" disabled={disabled} variant="link" size="sm" className={`flex h-auto min-h-11 max-w-full min-w-0 items-start justify-start px-0 pt-1 text-left whitespace-normal ${compact ? "text-xs" : "text-sm"}`}>{label}</Button></DialogTrigger>
    <DialogContent className="max-h-[calc(100dvh-32px)] w-[580px] max-w-[calc(100vw-32px)] overflow-y-auto">
      <DialogTitle className="pr-10 text-xl font-semibold">{title ?? `Supported ${product} networks`}</DialogTitle>
      <DialogDescription className={description ? "mt-2 text-sm text-(--muted)" : "sr-only"}>{description ?? `Available networks for ${product} trading.`}</DialogDescription>
      <div className="mt-4"><NetworkList networks={networks} /></div>
      <p className="mt-3 text-sm text-(--secondary-text)">
        Need another chain?{" "}
        <a className="inline-flex min-h-11 items-center text-(--link) hover:underline" href={SUPPORT_GROUP_URL} target="_blank" rel="noreferrer">Contact us</a>
      </p>
    </DialogContent>
  </Dialog>;
}
