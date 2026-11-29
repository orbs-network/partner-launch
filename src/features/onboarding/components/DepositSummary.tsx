import { DepositNetworkRow } from "./DepositNetworkRow";
import { FUNDING_AMOUNT } from "@/config/funding";
import { chainById, chainLogo } from "@/config/chains";

export function DepositSummary({ chainId }: { chainId: number | null }) {
  const chain = chainById(chainId);
  return (
    <>
      <section className="overflow-hidden rounded-[22px] border border-(--panel-border) bg-(--control-bg)" aria-labelledby="required-deposit-title">
        <div className="p-5 max-[720px]:p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 id="required-deposit-title" className="text-[13px] font-medium text-(--secondary-text)">Deposit amount</h2>
          </div>
          <div className="mt-4 flex items-center gap-3">
            <img src="/usdc.svg" alt="" width={44} height={44} className="size-11 shrink-0" />
            <div className="flex min-w-0 items-baseline gap-2.5">
              <strong className="text-[48px] leading-none font-semibold tracking-[-1.8px] text-(--text) tabular-nums max-[370px]:text-[44px]">{FUNDING_AMOUNT}</strong>{" "}
              <span className="text-lg font-medium text-(--muted)">USDC</span>
            </div>
          </div>
        </div>
        <DepositNetworkRow name={chain?.name ?? "Your chosen network"} logo={chain ? chainLogo(chain.id) : undefined} />
      </section>
      <p className="mt-3 text-[13px] leading-[1.7] text-(--muted)">Submitting records an assumed deposit for this Partner ID across its trading networks. No funds are collected.</p>
    </>
  );
}
