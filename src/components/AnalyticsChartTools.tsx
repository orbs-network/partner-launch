import { ChartColumn, ChevronDown, TrendingUp, ChartSpline } from "lucide-react";
import { analyticsRanges, selectableAnalyticsRanges, type AnalyticsRange } from "@/lib/analytics-range";

export type ChartType = "Bar" | "Line" | "Area";
const modes = [["Bar", ChartColumn], ["Line", ChartSpline], ["Area", TrendingUp]] as const;
const group = "inline-flex max-w-full items-center gap-0.5 rounded-[6px] border border-(--edge) bg-(--bg) p-0.5";
const control = "grid h-11 min-w-0 flex-1 cursor-pointer appearance-none place-items-center rounded-[4px] border-0 bg-transparent px-2 text-[11px] font-semibold whitespace-nowrap text-(--muted) transition-colors hover:bg-(--control-hover) hover:text-(--text) focus-visible:outline-2 focus-visible:outline-(--focus-ring) aria-pressed:bg-(--button-secondary) aria-pressed:text-(--text) max-md:min-w-11 max-md:text-[13px] md:pointer-fine:h-7 motion-reduce:transition-none";

export function ChartStyles({ title, value, onChange }: { title: string; value: ChartType; onChange: (type: ChartType) => void }) {
  return <>
    <label className="relative flex h-11 items-center rounded-md border border-(--edge) bg-(--bg) md:hidden">
      <select aria-label={`${title} chart type`} value={value} onChange={event => {
        const mode = modes.find(([type]) => type === event.target.value);
        if (mode) onChange(mode[0]);
      }} className="h-full appearance-none rounded-[5px] border-0 bg-transparent pr-7 pl-2.5 text-[13px] font-medium text-(--text) focus-visible:outline-2 focus-visible:outline-(--focus-ring)">
        {modes.map(([type]) => <option key={type}>{type}</option>)}
      </select>
      <ChevronDown size={13} aria-hidden className="pointer-events-none absolute right-2 text-(--muted)" />
    </label>
    <div role="group" aria-label={`${title} chart type`} className={group + " max-md:hidden"}>
      {modes.map(([type, Icon]) => <button key={type} type="button" aria-label={`${type} chart`} title={`${type} chart`} aria-pressed={value === type}
        data-focus-style="outline" className={control} onClick={() => onChange(type)}><Icon size={14} aria-hidden /></button>)}
    </div>
  </>;
}

export function ChartPeriods({ title, range, onChange }: { title: string; range: AnalyticsRange; onChange: (range: AnalyticsRange) => void }) {
  return <div role="group" aria-label={`${title} period`} className={group + " max-md:flex-1"}>
    {selectableAnalyticsRanges.map(key => <button key={key} type="button" title={analyticsRanges[key].label} aria-label={analyticsRanges[key].label}
      aria-pressed={range === key} data-focus-style="outline" className={control} onClick={() => onChange(key)}>{analyticsRanges[key].short}</button>)}
  </div>;
}
