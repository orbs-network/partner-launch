export function DepositNetworkRow({ name, logo, label = "Network" }: { name: string; logo?: string; label?: string }) {
  return (
    <dl className="m-0 min-w-0">
      <dt className="sr-only">{label}</dt>
      <dd className="m-0 flex min-w-0 items-center justify-end gap-2 text-right text-sm font-medium text-(--secondary-text)">
        {logo ? <img src={logo} alt="" width={20} height={20} className="size-5 shrink-0 rounded-full object-contain" /> : null}
        <span className="min-w-0 wrap-anywhere">{name}</span>
      </dd>
    </dl>
  );
}
