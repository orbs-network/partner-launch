import { Table } from "@/components/ui/table";
import { useState } from "react";
import { ArrowDown, ArrowUp, Check, ChevronLeft, ChevronRight, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { chainById } from "@/config/supported-chains";
import { CurrencyValue } from "./CurrencyValue";
import type { TraderMetrics } from "./trader-metrics";

const pageSize = 10;
export function TopUsersByVolume({ users, totalUsers, chainId }: Pick<TraderMetrics, "users" | "totalUsers"> & { chainId: number }) {
  const explorer = chainById(chainId)?.blockExplorers.default;
  const [page, setPage] = useState(0);
  const [ascending, setAscending] = useState(false);
  const [copied, setCopied] = useState("");
  const [manualCopy, setManualCopy] = useState("");
  const pages = Math.ceil(users.length / pageSize);
  if (!pages) return <p role="status" className="py-6 text-sm text-(--muted)">No traders in this period.</p>;
  const current = Math.min(page, pages - 1);
  const start = current * pageSize, end = Math.min(start + pageSize, users.length);
  const rows = ascending ? users.slice(users.length - end, users.length - start).reverse() : users.slice(start, end);
  async function copy(address: string) {
    try { await navigator.clipboard.writeText(address); setCopied(address); setManualCopy(""); }
    catch { setManualCopy(address); setCopied(""); }
  }
  return <>
    <Table containerClassName="mt-2" className="tabular-nums"><caption className="sr-only">Wallets ranked by executed trading volume in USD</caption>
      <thead><tr className="border-y border-(--edge) bg-(--soft) text-(--muted)">
        <th scope="col" className="px-3 text-left font-medium">Address</th><th scope="col" aria-sort={ascending ? "ascending" : "descending"} className="text-right">
          <Button variant="ghost" size="sm" type="button" className="h-11 gap-1 rounded-[6px] px-3 text-sm pointer-fine:h-8" onClick={() => { setAscending(!ascending); setPage(0); }}>
            Volume USD {ascending ? <ArrowUp size={14} aria-hidden /> : <ArrowDown size={14} aria-hidden />}
          </Button></th></tr></thead>
      <tbody>{rows.map(({ address, volume }) => <tr key={address} className="border-b border-(--edge)">
        <td className="py-1 pl-3 font-mono">
          {explorer ? <a href={`${explorer.url.replace(/\/+$/, "")}/address/${address}`} target="_blank" rel="noopener noreferrer"
            aria-label={`View ${address} on ${explorer.name} (opens in a new tab)`} title={address}
            className="rounded-sm text-(--link) underline underline-offset-3 hover:text-(--link-hover)">
            {address.slice(0,6)}…{address.slice(-4)}
          </a> : <span title={address}>{address.slice(0,6)}…{address.slice(-4)}</span>}
          <Button variant="ghost" size="icon-sm" type="button" title="Copy wallet address" aria-label={`Copy address ${address}`} onClick={() => void copy(address)} className="ml-1 size-11 rounded-[6px] align-middle pointer-fine:size-8">
            {copied === address ? <Check size={14} /> : <Copy size={14} />}</Button></td>
        <td className="py-2 pr-3 text-right font-medium"><CurrencyValue amount={volume}/></td>
      </tr>)}</tbody>
    </Table>
    <span role="status" className="sr-only">{copied && "Address copied"}</span>
    {manualCopy && <input aria-label="Select and copy wallet address" className="mt-2 w-full bg-(--surface) text-sm" readOnly value={manualCopy} onFocus={e => e.target.select()} />}
    {pages > 1 && <footer className="mt-auto flex items-center justify-between gap-2 pt-2 text-sm text-(--muted)">
      <span>{start + 1}–{end} of {users.length}{totalUsers > users.length ? ` top wallets (${totalUsers.toLocaleString()} total)` : ""}</span>
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="icon-sm" type="button" aria-label="Previous page" disabled={current === 0} className="size-11 rounded-[6px] border-(--edge) disabled:opacity-40 pointer-fine:size-8" onClick={() => setPage(current - 1)}><ChevronLeft size={16}/></Button>
        <span>{current + 1} of {pages}</span>
        <Button variant="ghost" size="icon-sm" type="button" aria-label="Next page" disabled={current === pages - 1} className="size-11 rounded-[6px] border-(--edge) disabled:opacity-40 pointer-fine:size-8" onClick={() => setPage(current + 1)}><ChevronRight size={16}/></Button>
      </div>
    </footer>}
  </>;
}
