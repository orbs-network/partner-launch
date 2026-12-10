import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminReferenceLink } from "./AdminReferenceLink";
import { AdminTable, AdminTableCell, AdminTablePagination, AdminTablePanel, AdminTableRow } from "./AdminTable";
import { ContentSkeleton } from "@/components/ContentSkeleton";
import { Button } from "@/components/ui/button";
import { chainById } from "@/config/supported-chains";
import { userErrorMessage } from "@/lib/error-message";
import { AdminCreditDialog } from "./AdminCreditDialog";
import { AdminTableSearch } from "./AdminTableSearch";
import type { AdminDeposit, AdminDepositPage } from "./admin-deposit";
import { depositRequest } from "./deposit-request";

const columns = ["Payment", "Wallet", "Status", "Amount", "Transaction hash", "Recorded"];
const date = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function DepositRow({ row }: { row: AdminDeposit }) {
  const chain = chainById(row.chainId);
  const explorer = chain?.blockExplorers.default.url;
  const product = row.product === "spot" ? "Spot" : "Perps";
  const label = row.kind === "credit" ? product + " credit" : row.kind === "balance" ? "Perps balance" : product + (row.kind === "fee" ? " fee" : " deposit");
  function reference(value: string, path: "address" | "tx") {
    return explorer ? <AdminReferenceLink value={value} href={`${explorer}/${path}/${value}`} target="_blank" rel="noopener noreferrer" />
      : <span className="select-text font-mono [overflow-wrap:anywhere]">{value}</span>;
  }
  return <AdminTableRow>
    <AdminTableCell className="col-span-2 font-semibold">{label}</AdminTableCell>
    <AdminTableCell label="Wallet" className="col-span-2">{reference(row.wallet, "address")}</AdminTableCell>
    <AdminTableCell label="Status">{row.status}</AdminTableCell>
    <AdminTableCell label="Amount"><span className="tabular-nums">{row.amount == null ? "Unknown" : `${Number(row.amount)} USDC`}</span>
      <span className="block text-(--muted)">{chain?.name ?? `Chain ${row.chainId}`}</span></AdminTableCell>
    <AdminTableCell label="Transaction hash">{row.hash ? reference(row.hash, "tx") : <span className="text-(--muted)">{row.kind === "credit" ? "Manual credit" : "No hash recorded"}</span>}</AdminTableCell>
    <AdminTableCell label="Recorded" className="text-(--secondary-text)"><time dateTime={row.recordedAt}>{date.format(new Date(row.recordedAt))}</time>
      {row.grantedBy && <span className="block text-(--muted) [overflow-wrap:anywhere]">Granted by {row.grantedBy}</span>}</AdminTableCell>
  </AdminTableRow>;
}

export function AdminDeposits({ email }: { email: string }) {
  const client = useQueryClient();
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const key = ["admin-deposits", email];
  const query = useQuery({ queryKey: [...key, search, page], gcTime: 0, retry: false,
    queryFn: ({ signal }) => depositRequest<AdminDepositPage>(client, { action: "deposits", page, search }, signal) });
  return <AdminTablePanel title="All deposits" refreshScope={key} search={
    <AdminTableSearch label="Search deposits" placeholder="Payment, wallet or hash"
      onSearch={value => { setPage(0); setSearch(value); }} />
  } actions={
    <AdminCreditDialog email={email} onSaved={() => { setPage(0); void client.invalidateQueries({ queryKey: key }); }} />
  }>
    {query.isError ? <div role="alert" className="flex flex-wrap items-center gap-3 border-t border-(--edge) p-4 text-sm">
      {userErrorMessage(query.error, "Couldn’t load deposits.")}<Button variant="secondary" size="sm" className="min-h-11" onClick={() => void query.refetch()}>Try again</Button>
    </div> : query.isPending ? <div className="p-5"><ContentSkeleton label="Loading deposits and fees" /></div>
      : query.data.deposits.length ? <AdminTable label="All deposits" columns={columns}>
        {query.data.deposits.map(row => <DepositRow key={row.product + row.kind + row.id} row={row} />)}
      </AdminTable> : <p role="status" className="border-t border-(--edge) p-5 text-sm text-(--muted)">{search ? "No deposits or fees match this search." : "No deposits or fees on this page."}</p>}
    <AdminTablePagination label="Deposit pages" page={page} count={query.data?.deposits.length ?? 0} hasMore={query.data?.hasMore} onPageChange={setPage} />
  </AdminTablePanel>;
}
