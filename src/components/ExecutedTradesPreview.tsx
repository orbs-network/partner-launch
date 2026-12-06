import type { ReactNode } from "react";
import { ChartPreview } from "./ChartPreview";

export function ExecutedTradesPreview({ children }: { children: ReactNode }) {
  return <ChartPreview title="Executed trades" target="executed-trades-chart">{children}</ChartPreview>;
}
