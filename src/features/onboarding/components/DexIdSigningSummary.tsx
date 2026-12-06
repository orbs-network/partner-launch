import type { Address } from "viem";
import { Card } from "@/components/ui/card";
import { useOnboardingStore } from "../store";
import { RevenueWalletLink } from "./RevenueWalletLink";
import { SetupSummaryRow } from "./SetupSummaryRow";

export function DexIdSigningSummary({ address, chainId }: { address: Address; chainId: number }) {
  const name = useOnboardingStore(state => state.displayName);

  return (
    <Card role="group" aria-label="Dex ID registration details" className="rounded-[20px] border-(--edge) bg-(--control-bg) px-4 shadow-none sm:px-5">
      {name && <SetupSummaryRow label="DEX name">
        <strong className="text-lg leading-snug font-semibold text-(--text)">{name}</strong>
      </SetupSummaryRow>}
      <SetupSummaryRow label="Owner wallet">
        <span className="font-mono text-[13px]" translate="no">
          <RevenueWalletLink address={address} chainIds={[chainId]} walletLabel="owner wallet" />
        </span>
      </SetupSummaryRow>
    </Card>
  );
}
