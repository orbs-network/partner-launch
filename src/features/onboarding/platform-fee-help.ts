export const PERPS_PLATFORM_FEE_HELP = "Set a fee from 0% to 0.1%. It is charged on the notional value of every filled trade, whether buy or sell.";
export const SPOT_PLATFORM_FEE_HELP = "Set a platform fee from 0% to 1%. It is charged on every completed swap and sent to your revenue wallet.";
export const ZERO_PLATFORM_FEE_HELP = "At 0%, your DEX earns no platform fee.";

export function platformFeeHint(feeTenthsBps: number | null | undefined, product: "spot" | "perps") {
  if (feeTenthsBps == null) return;
  if (feeTenthsBps === 0) return ZERO_PLATFORM_FEE_HELP;
  // On $10,000 of volume, one tenth of a basis point earns $0.10.
  const amount = (feeTenthsBps / 10).toFixed(2);
  return product === "spot"
    ? `$${amount} for every $10,000 swapped.`
    : `Up to $${amount} for every $10,000 in trading volume`;
}
