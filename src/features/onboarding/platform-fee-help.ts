export const PERPS_PLATFORM_FEE_HELP = "Choose your share of the trading fee, up to 10 bps (0.1%) of the trade size. It comes from the platform fee users already pay. If a user pays less than your rate, you receive the fee they paid.";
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
