import { erc20Abi, formatUnits, parseUnits, type Address } from "viem";
import type { Config } from "wagmi";
import { readContract } from "wagmi/actions";
import { FUNDING_CHAIN_ID, FUNDING_TOKEN_ADDRESS, FUNDING_TOKEN_DECIMALS, SPOT_DEPLOYMENT_FEE_AMOUNT } from "@/config/funding";

export const spotTransferAmount = parseUnits(SPOT_DEPLOYMENT_FEE_AMOUNT, FUNDING_TOKEN_DECIMALS);

export async function checkSpotTransferBalance(config: Config, payer: Address) {
  let balance: bigint;
  try {
    balance = await readContract(config, { chainId: FUNDING_CHAIN_ID, address: FUNDING_TOKEN_ADDRESS,
      abi: erc20Abi, functionName: "balanceOf", args: [payer] });
  } catch {
    throw new Error("Couldn’t check your USDC balance on Arbitrum. Try again.");
  }
  if (balance < spotTransferAmount) {
    const available = formatUnits(balance, FUNDING_TOKEN_DECIMALS);
    throw new Error(`Your wallet has ${available} native USDC on Arbitrum. The deployment fee requires ${SPOT_DEPLOYMENT_FEE_AMOUNT} USDC.`);
  }
}

export function transferExceedsBalance(error: unknown): boolean {
  if (typeof error === "string") return /transfer amount exceeds balance/i.test(error);
  return !!error && typeof error === "object" &&
    (("message" in error && typeof error.message === "string" && transferExceedsBalance(error.message)) ||
      ("cause" in error && error.cause !== error && transferExceedsBalance(error.cause)));
}
