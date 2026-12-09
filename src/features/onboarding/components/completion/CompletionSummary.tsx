import { cn } from "@/lib/utils";
import { SetupSummary, type SetupSummaryData } from "../SetupSummary";

type CompletionSummaryProps = SetupSummaryData & {
  dexId?: string;
  className?: string;
};

export function CompletionSummary({ dexId, className, ...draft }: CompletionSummaryProps) {
  return <SetupSummary draft={draft} dexId={dexId} className={cn("mt-3", className)} />;
}
