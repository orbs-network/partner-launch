import type { ReactNode } from "react";
import { ChartPreview } from "./ChartPreview";

export function ExecutedTradesPreview({ children, description }: { description?: string; children: ReactNode }) {
  return <ChartPreview title="Executed trades" target="executed-trades-chart" description={description}>{children}</ChartPreview>;
}
