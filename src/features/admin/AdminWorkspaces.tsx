import { WorkspaceStatusBadge } from "../pending-requests/WorkspaceStatusBadge";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { isPlainLinkClick, navigateWithinApp } from "@/hooks/useSearchLocation";
import { adminWorkspacePath } from "./admin-workspace";
import { Tooltip } from "radix-ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ContentSkeleton } from "@/components/ContentSkeleton";
import { adminSessionKey } from "./useAdminSession";
import { AdminTradingStatus } from "./AdminTradingStatus";
import { ADMIN_PAGE_SIZE, type AdminWorkspacePage, type AdminWorkspace } from "./admin-workspace";

const dates = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const columns = ["Workspace", "Wallet", "Workspace status", "Trading status", "Created"];
const statusLabels = { created: "Created", pending: "Pending", approved: "Approved", cancelled: "Cancelled" };
const mobileLabel = "block text-xs text-(--muted) md:hidden";

function WorkspaceRow({ workspace, onOpen }: { workspace: AdminWorkspace; onOpen: (event: MouseEvent<HTMLAnchorElement>, id: string) => void }) {
  const href = adminWorkspacePath(workspace.id);
  const wallet = workspace.reviewOnly ? workspace.claimedWallet : workspace.owner;
  const walletLabel = workspace.reviewOnly ? "Connected wallet (unverified)" : "Owner wallet";
  return <tr className="relative grid grid-cols-2 gap-x-4 gap-y-3 border-t border-(--edge) p-4 text-sm hover:bg-(--control-hover) focus-within:bg-(--control-hover) md:table-row md:[&>td]:px-4 md:[&>td]:py-4">
    <td className="col-span-2 align-middle">
      <div className="flex items-baseline gap-2 md:justify-center">
        <a id={`admin-row-${workspace.id}`} href={href} title={workspace.name} onClick={event => onOpen(event, workspace.id)} className="min-w-0 truncate font-semibold after:absolute after:inset-0 after:content-[''] focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-(--focus-ring)">{workspace.name}</a>
        <span aria-hidden="true" className="text-(--muted)">·</span><span className="shrink-0 text-xs text-(--muted)">{workspace.product === "spot" ? "Spot" : "Perps"}</span>
      </div>
    </td>
    <td className="col-span-2 align-middle"><span className={mobileLabel}>{walletLabel}</span>
      {wallet ? <Tooltip.Provider delayDuration={150}><Tooltip.Root>
        <Tooltip.Trigger asChild><a href={href} onClick={event => onOpen(event, workspace.id)} aria-label={`Open ${workspace.name} workspace, ${walletLabel} ${wallet}`} className="relative z-10 hover:underline whitespace-nowrap rounded-sm font-mono text-xs text-(--secondary-text) focus-visible:outline-2 focus-visible:outline-(--focus-ring)">
          <span aria-hidden="true">{wallet.slice(0, 6)}…{wallet.slice(-4)}</span>
          {workspace.reviewOnly && <span aria-hidden="true" className="ml-1 hidden text-xs text-(--muted) md:inline">Unverified</span>}
          <span className="sr-only">{wallet}</span>
        </a></Tooltip.Trigger>
        <Tooltip.Portal><Tooltip.Content sideOffset={6} collisionPadding={8} className="z-50 max-w-[calc(100vw-1rem)] rounded-lg border border-(--edge) bg-(--surface) px-3 py-2 font-mono text-xs text-(--text) shadow-lg [overflow-wrap:anywhere]">
          {wallet}
        </Tooltip.Content></Tooltip.Portal>
      </Tooltip.Root></Tooltip.Provider> : <span className="text-xs text-(--secondary-text)">Unavailable</span>}
    </td>
    <td className="align-middle"><span className={mobileLabel}>Workspace status</span>{workspace.status === "pending" ? <WorkspaceStatusBadge status="pending" /> : <span className="inline-flex rounded-full bg-(--primary-soft) px-2.5 py-1 text-xs font-medium">{statusLabels[workspace.status]}</span>}</td>
    <td className="align-middle"><span className={mobileLabel}>Trading status</span><AdminTradingStatus workspace={workspace} /></td>
    <td className="align-middle text-(--secondary-text)"><span className={mobileLabel}>Created</span><time dateTime={workspace.createdAt}>{dates.format(new Date(workspace.createdAt))}</time></td>
  </tr>;
}

export function AdminWorkspaces({ email }: { email: string }) {
  const client = useQueryClient();
  const [saved] = useState(() => {
    const queue = window.history.state?.adminDirectory;
    if (queue?.email === email && typeof queue.search === "string" && Number.isSafeInteger(queue.page) && queue.page >= 0)
      return { search: queue.search as string, page: queue.page as number, row: typeof queue.row === "string" ? queue.row : null };
    return { search: "", page: 0, row: null };
  });
  const [page, setPage] = useState(saved.page);
  const [input, setInput] = useState(saved.search);
  const [search, setSearch] = useState(saved.search);
  const pendingFocus = useRef(saved.row);
  const searchRef = useRef<HTMLInputElement>(null);
  function openWorkspace(event: MouseEvent<HTMLAnchorElement>, row: string) {
    if (!isPlainLinkClick(event)) return;
    window.history.replaceState({ adminDirectory: { email, search, page, row } }, "");
    navigateWithinApp(event, { fromAdminDirectory: true });
  }
  const query = useQuery({
    queryKey: ["admin-workspaces", email, search, page], gcTime: 0, retry: false,
    queryFn: async (): Promise<AdminWorkspacePage> => {
      const response = await fetch("/api/admin-requests", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "list", page, search }) });
      if (response.status === 401) void client.resetQueries({ queryKey: adminSessionKey });
      if (!response.ok) throw new Error("Workspaces could not be loaded.");
      return response.json();
    },
  });
  useEffect(() => {
    if (!pendingFocus.current || !query.data) return;
    const row = document.getElementById(`admin-row-${pendingFocus.current}`);
    (row ?? searchRef.current)?.focus();
    pendingFocus.current = null;
  }, [query.data]);
  const rows = query.data?.workspaces ?? [];
  return <section aria-labelledby="admin-workspaces-title" className="mt-6 overflow-hidden rounded-2xl border border-(--edge) bg-(--surface)">
    <header className="flex flex-wrap items-center justify-between gap-3 p-4 md:p-5">
      <h2 id="admin-workspaces-title" className="text-lg font-semibold">All workspaces</h2>
      <form role="search" className="flex max-w-full items-center gap-1 max-sm:w-full" onSubmit={event => { event.preventDefault(); setPage(0); setSearch(input.trim()); }}>
        <Input ref={searchRef} aria-label="Search by name, ID or wallet" type="search" maxLength={160} placeholder="Name, ID or wallet" value={input}
          onChange={event => { setInput(event.target.value); if (!event.target.value) { setPage(0); setSearch(""); } }} className="min-h-11 min-w-0 md:w-64" />
        <Button size="icon" variant="ghost" type="submit" aria-label="Search workspaces" className="size-11"><Search size={17} /></Button>
      </form>
    </header>
    {query.isError ? <div role="alert" className="border-t border-(--edge) p-5 text-sm">Workspaces could not be loaded. <Button variant="ghost" size="sm" className="min-h-11" onClick={() => void query.refetch()}>Try again</Button></div>
      : query.isPending ? <div className="p-5"><ContentSkeleton label="Loading workspaces" /></div>
      : rows.length ? <table aria-label="All workspaces" className="block w-full border-collapse text-left md:table md:table-fixed md:text-center">
        <thead className="sr-only md:not-sr-only md:table-header-group"><tr className="bg-(--control-hover) text-xs font-medium text-(--muted)">{columns.map((label, index) =>
          <th key={label} scope="col" className={`px-4 py-3 font-medium ${index === 0 ? "w-[27%]" : index === 1 ? "w-[21%]" : ""}`}>{label}</th>)}</tr></thead>
        <tbody className="block md:table-row-group">{rows.map(workspace => <WorkspaceRow key={workspace.id} workspace={workspace} onOpen={openWorkspace} />)}</tbody>
      </table> : <p role="status" className="border-t border-(--edge) p-5 text-sm text-(--muted)">{search ? "No workspaces match this search." : "No workspaces on this page."}</p>}
    {(page > 0 || query.data?.hasMore) && <nav aria-label="Workspace pages" className="flex items-center justify-between gap-2 border-t border-(--edge) px-4 py-2 text-sm text-(--muted)">
      <span>{rows.length ? `${page * ADMIN_PAGE_SIZE + 1}–${page * ADMIN_PAGE_SIZE + rows.length}` : `Page ${page + 1}`}</span>
      <div className="flex gap-1"><Button variant="ghost" size="sm" className="min-h-11" disabled={!page} onClick={() => setPage(page - 1)}><ChevronLeft size={16} />Previous</Button>
      <Button variant="ghost" size="sm" className="min-h-11" disabled={!query.data?.hasMore} onClick={() => setPage(page + 1)}>Next<ChevronRight size={16} /></Button></div></nav>}
  </section>;
}
