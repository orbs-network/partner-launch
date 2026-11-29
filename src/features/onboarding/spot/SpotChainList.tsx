import { spotSupportedChains } from "@/config/spot-chains";
import { NetworkList } from "../components/SupportedNetworksDialog";

export function SpotChainList() {
  return <NetworkList networks={spotSupportedChains} />;
}
