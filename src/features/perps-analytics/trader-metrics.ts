export interface TraderMetrics {
  tokens: string[];
  days: { timestamp: number; unique: number; shares: number[]; otherShare: number; newUsers: number; cumulative: number }[];
  users: { address: string; volume: number }[];
  totalUsers: number;
  indexedWalletCount?: number;
}
