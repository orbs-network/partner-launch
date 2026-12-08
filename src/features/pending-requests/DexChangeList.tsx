import { ChevronDown } from "lucide-react";
import type { DexChange } from "./dex-changes";

const formatDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" });

export function DexChangeList({ changes, expandable }: { changes: DexChange[]; expandable: boolean }) {
  const groups = new Map<string, DexChange[]>();
  for (const change of changes) {
    const group = groups.get(change.date);
    if (group) group.push(change);
    else groups.set(change.date, [change]);
  }

  return <div className="divide-y divide-(--edge)">
    {Array.from(groups, ([date, entries]) => (
      <div key={date} className="grid gap-1 py-3 sm:grid-cols-[6rem_minmax(0,1fr)] sm:gap-4">
        <h4 className="text-[13px] font-medium text-(--muted) sm:pt-3">
          <time dateTime={date}>{formatDate.format(new Date(date + "T00:00:00Z"))}</time>
        </h4>
        <ul role="list" className="m-0 min-w-0 list-none p-0">
          {entries.map(entry => (
            <li key={entry.id} className="relative pl-4 before:absolute before:top-[1.2rem] before:left-0 before:size-1.5 before:rounded-full before:bg-(--link)">
              {expandable ? (
                <details className="group">
                  <summary className="flex min-h-11 cursor-pointer list-none items-start justify-between gap-3 rounded-md py-2.5 text-sm leading-6 font-medium hover:text-(--link) [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 wrap-anywhere">{entry.title}</span>
                    <ChevronDown size={15} aria-hidden="true" className="mt-1 shrink-0 text-(--muted) group-open:rotate-180" />
                  </summary>
                  <p className="pb-3 text-[13px] leading-relaxed whitespace-pre-wrap wrap-anywhere text-(--secondary-text)">{entry.description}</p>
                </details>
              ) : (
                <div className="py-2.5">
                  <p className="text-sm leading-6 font-medium wrap-anywhere">{entry.title}</p>
                  {entry.description && <p className="mt-1 text-[13px] leading-relaxed whitespace-pre-wrap wrap-anywhere text-(--secondary-text)">{entry.description}</p>}
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    ))}
  </div>;
}
