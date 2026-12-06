import { CalendarDays, ChartColumn, TrendingUp, ChartSpline } from "lucide-react";
import { Popover } from "radix-ui";
import { useId, useState } from "react";
import { analyticsRanges, analyticsWindow, isAnalyticsRange, isPreset, type AnalyticsRange } from "@/lib/analytics-range";

export type ChartType = "Bar" | "Line" | "Area";
const modes = [["Bar", ChartColumn], ["Line", ChartSpline], ["Area", TrendingUp]] as const;
const group = "inline-flex max-w-full items-center rounded-lg border border-(--edge) px-0.5";
const control = "relative grid h-11 min-w-0 flex-1 cursor-pointer appearance-none place-items-center rounded-none border-0 bg-transparent px-2 text-[11px] font-semibold whitespace-nowrap text-(--muted) hover:text-(--text) focus-visible:outline-2 focus-visible:outline-(--focus-ring) aria-pressed:text-(--text) aria-pressed:after:absolute aria-pressed:after:inset-x-2 aria-pressed:after:bottom-0 aria-pressed:after:h-0.5 aria-pressed:after:rounded-full aria-pressed:after:bg-current pointer-fine:h-8";

export function ChartStyles({ title, value, onChange }: { title: string; value: ChartType; onChange: (type: ChartType) => void }) {
  return <div role="group" aria-label={`${title} chart type`} className={group}>
    {modes.map(([type, Icon]) => <button key={type} type="button" aria-label={`${type} chart`} title={`${type} chart`} aria-pressed={value === type}
      data-focus-style="outline" className={control} onClick={() => onChange(type)}><Icon size={14} aria-hidden /></button>)}
  </div>;
}

function CalendarForm({ range, onApply }: { range: AnalyticsRange; onApply: (range: AnalyticsRange) => void }) {
  const id = useId();
  const [now] = useState(Date.now);
  const day = (timestamp: number) => new Date(timestamp).toISOString().slice(0, 10);
  const window = analyticsWindow(range, now);
  const [start, setStart] = useState(day(isPreset(range) ? window.end - (window.days - 1) * 86_400_000 : window.start));
  const [end, setEnd] = useState(day(window.end));
  const [error, setError] = useState("");
  return <form aria-labelledby={id} className="grid gap-3" onSubmit={event => {
    event.preventDefault();
    const selection = `${start}..${end}`;
    if (isAnalyticsRange(selection)) onApply(selection);
    else setError("Choose up to 365 days, ending today or earlier.");
  }}>
    <h4 id={id} className="m-0 text-sm font-semibold">Date range · UTC</h4>
    {([{ label: "From", value: start, set: setStart }, { label: "Through", value: end, set: setEnd }]).map(field =>
      <label key={field.label} className="grid gap-1 text-xs text-(--muted)">{field.label}
        <input type="date" required max={day(now)} value={field.value} onChange={event => { field.set(event.target.value); setError(""); }}
          className="min-h-11 rounded-md border border-(--edge) bg-(--control-bg) px-2 text-sm text-(--text)" />
      </label>)}
    {error && <p role="alert" className="text-xs text-(--danger)">{error}</p>}
    <button className="min-h-11 rounded-lg border-0 bg-(--primary) px-4 text-sm font-medium text-(--primary-foreground)" type="submit">Apply dates</button>
  </form>;
}

export function ChartPeriods({ title, range, onChange }: { title: string; range: AnalyticsRange; onChange: (range: AnalyticsRange) => void }) {
  const [open, setOpen] = useState(false);
  const custom = !isPreset(range);
  return <div role="group" aria-label={`${title} period`} className={group}>
    {Object.entries(analyticsRanges).map(([key, option]) => <button key={key} type="button" title={option.label} aria-label={option.label}
      aria-pressed={range === key} data-focus-style="outline" className={control} onClick={() => { if (isPreset(key)) onChange(key); }}>{option.short}</button>)}
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild><button type="button" className={control} aria-label={`Choose dates for ${title}`} aria-pressed={custom}
        title={custom ? range.replace("..", " – ") : "Choose dates"} data-focus-style="outline"><CalendarDays size={14} aria-hidden /></button></Popover.Trigger>
      <Popover.Portal><Popover.Content aria-label={`Date range for ${title}`} align="end" sideOffset={6} collisionPadding={12}
        className="z-50 w-56 rounded-xl border border-(--edge) bg-(--surface) p-4 text-(--text) shadow-lg">
        <CalendarForm range={range} onApply={value => { onChange(value); setOpen(false); }} />
      </Popover.Content></Popover.Portal>
    </Popover.Root>
  </div>;
}
