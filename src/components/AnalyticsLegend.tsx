export function AnalyticsLegend({ items }: { items: { key: string; name: string; color: string }[] }) {
  return <ul aria-label="Chart series" className="mx-0 my-3 flex list-none flex-wrap items-center gap-1.5 p-0 text-xs text-(--secondary-text)">
    {items.map(item => <li key={item.key} className="inline-flex items-center gap-1.5 rounded-full border border-(--edge) bg-(--bg) px-2.5 py-1">
      <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
      {item.name}
    </li>)}
  </ul>;
}
