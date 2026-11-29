import { Globe } from "lucide-react";
import { chainLogo, selectablePerpsChains } from "@/config/chains";
import { SupportedNetworksDialog } from "../components/SupportedNetworksDialog";
import { IntegrationChoice } from "../components/IntegrationChoice";
import { useOnboardingStore } from "../store";

const networks = selectablePerpsChains.map(({ id, name }) => ({ id, name, logo: chainLogo(id) }));

export function IntegrationChoiceStep({ error, disabled }: { error: string; disabled: boolean }) {
  const selected = useOnboardingStore(state => state.integrationMode);
  const select = useOnboardingStore(state => state.setIntegrationMode);
  return <>
    <IntegrationChoice product="Perps" selected={selected === "api" ? "existing" : selected} onSelect={value => select(value === "existing" ? "api" : value)} error={error} disabled={disabled} />
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
      <Globe size={20} className="shrink-0 text-(--link)" aria-hidden="true" />
      <p className="flex-1 text-sm font-semibold">{networks.length} supported networks</p>
      <SupportedNetworksDialog product="Perps" networks={networks} label="View networks" disabled={disabled} />
    </div>
  </>;
}
