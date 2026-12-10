import { isAddress, zeroAddress } from "viem";

export type DepositProduct = "perps" | "spot";
export const maxCreditAddresses = 50;

export function creditAddressError(value: string, previous: readonly string[]) {
  if (!isAddress(value.trim()) || value.trim().toLowerCase() === zeroAddress) return "Enter a valid, non-zero wallet address.";
  if (previous.some(address => address.trim().toLowerCase() === value.trim().toLowerCase())) return "This wallet is already in the list.";
}

export interface AdminDeposit {
  id: string;
  product: DepositProduct;
  kind: "deposit" | "fee" | "balance" | "credit";
  status: "Verified" | "Awaiting payment" | "Unconfirmed" | "Available" | "Applied" | "Historical";
  wallet: string;
  hash: string | null;
  chainId: number;
  amount: string | null;
  recordedAt: string;
  grantedBy: string | null;
}

export interface AdminDepositPage { deposits: AdminDeposit[]; hasMore: boolean }
