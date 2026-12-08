import { useAccount } from "wagmi";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Globe } from "lucide-react";
import { chainLogo, selectablePerpsChains } from "@/config/chains";
import { SupportedNetworksDialog } from "../components/SupportedNetworksDialog";
import { IntegrationChoice } from "../components/IntegrationChoice";
import { useOnboardingStore } from "../store";

const networks = selectablePerpsChains.map(({ id, name }) => ({ id, name, logo: chainLogo(id) }));

export function IntegrationChoiceStep({ error, disabled, conflictingCode }: { error: string; disabled: boolean; conflictingCode?: string | null }) {
  const { address } = useAccount();
  const selected = useOnboardingStore(state => state.integrationMode);
  const select = useOnboardingStore(state => state.setIntegrationMode);
  return <>
    <IntegrationChoice product="Perps" selected={selected === "api" ? "existing" : selected} onSelect={value => select(value === "existing" ? "api" : value)} error={error} disabled={disabled} />
    {conflictingCode && <Dialog key={`${address}-${conflictingCode}`} defaultOpen>
      <DialogTrigger asChild><Button type="button" variant="link" size="sm" className="mt-2 min-h-11 whitespace-normal text-left text-sm">This wallet already has a referral code</Button></DialogTrigger>
      <DialogContent>
        <DialogTitle className="pr-9">This wallet already has a referral code</DialogTitle>
        <DialogDescription>This wallet is linked to <strong>{conflictingCode}</strong>. Disconnect it using the wallet menu, then connect a different wallet to launch perpetuals.</DialogDescription>
      </DialogContent>
    </Dialog>}
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
      <Globe size={20} className="shrink-0 text-(--link)" aria-hidden="true" />
      <p className="flex-1 text-sm font-semibold">{networks.length} supported networks</p>
      <SupportedNetworksDialog product="Perps" networks={networks} label="View networks" disabled={disabled} />
    </div>
  </>;
}
