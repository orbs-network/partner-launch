import { spotSupportedChains } from "@/config/spot-chains";
import { SupportedNetworksDialog } from "../components/SupportedNetworksDialog";

export function SpotNetworksDialog({ label = "View all networks", compact = false, disabled, networks }: { label?: string; compact?: boolean; disabled?: boolean; networks?: readonly { id: number; name: string }[] }) {
  const displayed = networks?.map(network => ({ ...network, logo: spotSupportedChains.find(chain => chain.id === network.id)?.logo })) ?? spotSupportedChains;
  return <SupportedNetworksDialog product="Spot" networks={displayed} label={label} compact={compact} disabled={disabled} title={networks ? "Networks" : undefined} description={networks ? "Networks listed when this setup was submitted. Your DEX may not be deployed on all of them." : undefined} />;
}
