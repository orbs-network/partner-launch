import { FieldHelp } from "./FieldHelp";

const descriptions: Record<string, string> = {
  "Total volume": "USD value of completed trades in each interval of the selected period.",
  "Executed trades": "Number of trades completed during the selected period.",
  "Open interest": "Total USD value of positions that were open at each recorded snapshot.",
  "Net deposits": "Deposited collateral minus completed withdrawals in each interval.",
  "Top markets by volume": "The five markets with the highest executed USD volume over the selected period. Each color represents a market.",
  "Platform fees": "Platform fees recorded on executed trades, in USDC. Coverage shows how many trades reported a fee.",
  "Cumulative new users": "Daily new users counts wallets trading for the first time. The cumulative line adds those wallets over time.",
  "Top users by volume": "Trading wallets ranked by the USD value of their executed trades during the selected period.",
  "Trading volume": "USD value of submitted Spot orders with an available price, grouped by submission time.",
  "Submitted orders": "Number of Spot orders submitted in each interval, across all order statuses.",
  "Order outcomes": "Current statuses of Spot orders submitted during the selected period.",
  "Placed Orders by network": "Submitted orders grouped by network. Each bar shows that network’s share of the order count.",
  "Spot fees": "Execution fees and referral payouts reported for settled fills on orders submitted during the selected period.",
  "Top markets": "The five markets with the highest executed notional. The bars show each market’s share of total volume.",
};

export function ChartHelp({ title, caption, note }: { title: string; caption?: string; note?: string }) {
  const description = caption ?? descriptions[title];
  if (!description && !note) return null;
  return <FieldHelp label={title}>{description}{note && <p className="mt-1">{note}</p>}</FieldHelp>;
}
