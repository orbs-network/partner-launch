export function DepositNetworkRow({ name, logo }: { name: string; logo?: string }) {
  return (
    <dl className="m-0 flex items-center justify-between gap-4 border-t border-(--edge) bg-(--surface) px-5 py-3.5 max-[720px]:px-4">
      <dt className="shrink-0 text-xs text-(--muted)">Network</dt>
      <dd className="m-0 flex min-w-0 items-center justify-end gap-2 text-right text-[13px] font-medium text-(--secondary-text)">
        {logo ? <img src={logo} alt="" width={20} height={20} className="size-5 shrink-0 rounded-full bg-white object-contain" /> : null}
        <span className="min-w-0 wrap-anywhere">{name}</span>
      </dd>
    </dl>
  );
}
