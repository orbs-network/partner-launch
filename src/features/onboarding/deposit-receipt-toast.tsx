import { toast } from "sonner";
import type { Hash } from "viem";
import { chainById } from "@/config/supported-chains";

export function showDepositReceipt(chainId: number, hash: Hash, amountUsdc?: string, id = `perps-deposit-receipt-${chainId}-${hash}`) {
  const chain = chainById(chainId);
  if (!chain) return;
  toast.success("Deposit successful", {
    id,
    duration: 10_000,
    dismissible: true,
    closeButton: true,
    description: (
      <span className="flex flex-wrap items-center gap-x-2">
        {amountUsdc ? `${amountUsdc} USDC on ${chain.name}` : chain.name}
        <a href={`${chain.blockExplorers.default.url}/tx/${hash}`} target="_blank" rel="noopener noreferrer"
          className="font-medium text-(--link) underline underline-offset-2">View receipt</a>
      </span>
    ),
  });
}
