/** Perps market labels use the base asset while data keys retain the full contract symbol. */
export function marketToken(symbol: string): string {
  return symbol.replace(/[-_/]?(?:USDT|USDC|USD)$/i, "") || symbol;
}
