import { spotSupportedChains } from "@/config/spot-chains";
import { SupportedNetworksDialog } from "../components/SupportedNetworksDialog";

export function SpotNetworksDialog({ label = "View all networks", compact = false }: { label?: string; compact?: boolean }) {
  return <SupportedNetworksDialog product="Spot" networks={spotSupportedChains} label={label} compact={compact} />;
}
