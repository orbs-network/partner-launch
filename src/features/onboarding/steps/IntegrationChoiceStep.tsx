import { useAccount } from "wagmi";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ChevronRight, Globe, TriangleAlert } from "lucide-react";
import { chainLogo, isSelectablePerpsChain, perpsNetworkOptions } from "@/config/chains";
import { SupportedNetworksDialog } from "../components/SupportedNetworksDialog";
import { IntegrationChoice } from "../components/IntegrationChoice";
import { useOnboardingStore } from "../store";

const networks = perpsNetworkOptions.map(({ id, name }) => ({ id, name, logo: chainLogo(id), comingSoon: !isSelectablePerpsChain(id) }));

export function IntegrationChoiceStep({ error, disabled, conflictingCode }: { error: string; disabled: boolean; conflictingCode?: string | null }) {
  const { address } = useAccount();
  const selected = useOnboardingStore(state => state.integrationMode);
  const select = useOnboardingStore(state => state.setIntegrationMode);
  return <>
    {conflictingCode && <Dialog key={`${address}-${conflictingCode}`} defaultOpen>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="mb-4 w-full justify-start gap-3 rounded-2xl border-(--warning-border) bg-(--warning-bg) px-4 py-3 text-left whitespace-normal text-(--warning-text) hover:border-(--warning-text) hover:bg-(--warning-bg) hover:text-(--warning-text)">
          <TriangleAlert size={21} aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] leading-snug font-semibold">This wallet already has a referral code</span>
            <span className="mt-1 block text-[13px] leading-snug font-normal">Connect a different wallet to continue.</span>
          </span>
          <ChevronRight size={18} aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="pr-9">This wallet already has a referral code</DialogTitle>
        <DialogDescription>This wallet is linked to <strong>{conflictingCode}</strong>. Disconnect it using the wallet menu, then connect a different wallet to launch perpetuals.</DialogDescription>
      </DialogContent>
    </Dialog>}
    <IntegrationChoice product="Perps" selected={selected === "api" ? "existing" : selected} onSelect={value => select(value === "existing" ? "api" : value)} error={error} disabled={disabled} />
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
      <Globe size={20} className="shrink-0 text-(--link)" aria-hidden="true" />
      <p className="flex-1 text-sm font-semibold">Available on Arbitrum One</p>
      <SupportedNetworksDialog product="Perps" networks={networks} label="View networks" title="Perps networks" description="Arbitrum One is available for new setups." disabled={disabled} />
    </div>
  </>;
}
