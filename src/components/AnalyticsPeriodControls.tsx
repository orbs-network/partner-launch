import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

export function AnalyticsPeriods<Range extends string>({ label, options, range, onChange, disabled }: {
  label: string;
  options: { key: Range; label: string }[];
  range: Range;
  onChange: (value: Range) => void;
  disabled?: boolean;
}) {
  return <div role="group" aria-label={label} className="flex rounded-[10px] border border-(--edge) bg-(--surface) px-1">
    {options.map(({ key, label: periodLabel }) => <button key={key} type="button" aria-label={periodLabel} disabled={disabled} title={periodLabel} aria-pressed={key === range}
        onClick={() => onChange(key)} className={cn("relative min-h-11 min-w-11 rounded-[6px] border-0 bg-transparent px-2 text-[13px] font-medium text-(--muted) uppercase disabled:opacity-60 hover:text-(--link) focus-visible:outline-2 focus-visible:outline-(--focus-ring)", key === range && "text-(--link) after:absolute after:inset-x-3 after:bottom-1 after:h-0.5 after:bg-current")}>{key}</button>)}
  </div>;
}

export function AnalyticsPeriodControls<Range extends string>({ label, ranges, range, onChange, refreshing, onRefresh }: {
  label: string;
  ranges: Record<Range, { label: string }>;
  range: Range;
  onChange: (value: Range) => void;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const options = (Object.keys(ranges) as Range[]).map(key => ({ key, label: ranges[key].label }));
  return <div className="flex items-center gap-2">
    <AnalyticsPeriods label={label} options={options} range={range} onChange={onChange} />
    <button type="button" aria-label="Refresh analytics" title="Refresh analytics" aria-busy={refreshing} disabled={refreshing} onClick={onRefresh}
      className="grid size-11 place-items-center rounded-[10px] border border-(--edge) bg-(--surface) text-(--muted) hover:text-(--link) focus-visible:outline-2 focus-visible:outline-(--focus-ring)">
      <RefreshCw size={16} aria-hidden="true" className={refreshing ? "animate-spin motion-reduce:animate-none" : undefined} />
    </button>
  </div>;
}
