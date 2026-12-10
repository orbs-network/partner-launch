import { portalFetch } from "../../lib/telemetry/portal-fetch.js";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { isPlainLinkClick, navigateWithinApp } from "@/hooks/useSearchLocation";
import { adminWorkspacePath } from "./admin-workspace";
import { AdminReferenceLink } from "./AdminReferenceLink";
import { AdminTable, AdminTableCell, AdminTablePagination, AdminTablePanel, AdminTableRow } from "./AdminTable";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminTableSearch } from "./AdminTableSearch";
import { Button } from "@/components/ui/button";
import { ContentSkeleton } from "@/components/ContentSkeleton";
import { adminSessionKey } from "./useAdminSession";
import { AdminWorkspaceTotals } from "./AdminWorkspaceTotals";
import type { AdminWorkspacePage, AdminWorkspace } from "./admin-workspace";

const dates = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const columns = ["Workspace", "Wallet", "Status", "Platform fees", "Total volume", "Created"];
const statusLabels = { created: "Created", pending: "Pending", approved: "Approved", cancelled: "Cancelled" };

function WorkspaceRow({ workspace, email, onOpen }: { email: string; workspace: AdminWorkspace; onOpen: (event: MouseEvent<HTMLAnchorElement>, id: string) => void }) {
  const href = adminWorkspacePath(workspace.id);
  const wallet = workspace.reviewOnly ? workspace.claimedWallet : workspace.owner;
  const walletLabel = workspace.reviewOnly ? "Connected wallet (unverified)" : "Owner wallet";
  return <AdminTableRow>
    <AdminTableCell className="col-span-2">
      <div className="flex items-baseline gap-2">
        <a id={`admin-row-${workspace.id}`} href={href} title={workspace.name} onClick={event => onOpen(event, workspace.id)} className="min-w-0 truncate font-semibold after:absolute after:inset-0 after:content-[''] focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-(--focus-ring)">{workspace.name}</a>
        <span aria-hidden="true" className="text-(--muted)">·</span><span className="shrink-0 text-(--muted)">{workspace.product === "spot" ? "Spot" : "Perps"}</span>
      </div>
    </AdminTableCell>
    <AdminTableCell label={walletLabel} className="col-span-2">
      {wallet ? <AdminReferenceLink value={wallet} href={href} onClick={event => onOpen(event, workspace.id)}
        aria-label={`Open ${workspace.name} workspace, ${walletLabel} ${wallet}`}>
        {workspace.reviewOnly && <span aria-hidden="true" className="hidden text-(--muted) lg:inline">Unverified</span>}
      </AdminReferenceLink> : <span className="text-(--secondary-text)">Unavailable</span>}
    </AdminTableCell>
    <AdminTableCell label="Status">{statusLabels[workspace.status]}</AdminTableCell>
    <AdminWorkspaceTotals workspace={workspace} email={email} />
    <AdminTableCell label="Created" className="text-(--secondary-text)"><time dateTime={workspace.createdAt}>{dates.format(new Date(workspace.createdAt))}</time></AdminTableCell>
  </AdminTableRow>;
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
      const response = await portalFetch("/api/admin-requests", { method: "POST", headers: { "Content-Type": "application/json" },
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
  return <AdminTablePanel title="All setups" refreshScope={["admin-workspaces", email]} search={
    <AdminTableSearch label="Search workspaces" placeholder="Name, ID or wallet" initialValue={saved.search} inputRef={searchRef}
      onSearch={value => { setPage(0); setSearch(value); }} />
  }>
    {query.isError ? <div role="alert" className="border-t border-(--edge) p-5 text-sm">Workspaces could not be loaded. <Button variant="ghost" size="sm" className="min-h-11 text-sm" onClick={() => void query.refetch()}>Try again</Button></div>
      : query.isPending ? <div className="p-5"><ContentSkeleton label="Loading workspaces" /></div>
      : rows.length ? <AdminTable label="All setups" columns={columns}>
        {rows.map(workspace => <WorkspaceRow key={workspace.id} workspace={workspace} email={email} onOpen={openWorkspace} />)}
      </AdminTable> : <p role="status" className="border-t border-(--edge) p-5 text-sm text-(--muted)">{search ? "No workspaces match this search." : "No workspaces on this page."}</p>}
    <AdminTablePagination label="Workspace pages" page={page} count={rows.length} hasMore={query.data?.hasMore} onPageChange={setPage} />
  </AdminTablePanel>;
}
