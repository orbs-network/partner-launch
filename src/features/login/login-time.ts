export function isCurrentLoginTime(signedAt: string): boolean {
  const timestamp = Date.parse(signedAt);
  const age = Date.now() - timestamp;
  return Number.isFinite(timestamp) && age >= -30_000 && age <= 12 * 60 * 60_000;
}

