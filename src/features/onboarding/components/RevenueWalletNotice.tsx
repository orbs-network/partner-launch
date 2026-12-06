import { useAccount } from "wagmi";
import { useOnboardingStore } from "../store";
import { RevenueWalletLink } from "./RevenueWalletLink";

export function RevenueWalletNotice() {
  const { address, status } = useAccount();
  const chainIds = useOnboardingStore(state => state.chainIds);
  return <>Your platform fees will be sent to your {status === "connected" && address
    ? <RevenueWalletLink address={address} chainIds={chainIds} label="connected wallet" />
    : "connected wallet"}.</>;
}
