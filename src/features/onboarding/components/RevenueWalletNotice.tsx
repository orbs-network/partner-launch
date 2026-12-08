import { arbitrum } from "viem/chains";
import { useAccount } from "wagmi";
import { RevenueWalletLink } from "./RevenueWalletLink";

export function RevenueWalletNotice() {
  const { address, isConnected } = useAccount();
  if (!isConnected || !address) return <>Your share of trading fees will be sent to your connected wallet.</>;

  return <>Your share of trading fees will be sent to connected wallet{" "}
    <span className="wrap-anywhere" translate="no">
      <RevenueWalletLink address={address} chainIds={[arbitrum.id]} walletLabel="connected wallet" showIcon={false} />
    </span>
  </>;
}
