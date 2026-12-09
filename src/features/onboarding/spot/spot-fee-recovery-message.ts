import type { Address, Hash } from "viem";

export interface SpotFeeRecovery {
  address: Address;
  origin: string;
  partnerId: string;
  hash: Hash;
  paymentId: string;
  issuedAt: string;
}

export function spotFeeRecoveryMessage(fee: SpotFeeRecovery): string {
  return [
    "Recover your Spot deployment fee", "",
    "Use this previously paid fee for your Spot workspace.",
    `Wallet: ${fee.address.toLowerCase()}`, `Website: ${fee.origin}`,
    `Dex ID: ${fee.partnerId}`, `Arbitrum transaction: ${fee.hash}`,
    `Draft: ${fee.paymentId}`, `Created at: ${fee.issuedAt}`,
  ].join("\n");
}
