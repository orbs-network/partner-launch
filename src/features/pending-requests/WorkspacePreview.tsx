import { Plus } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { Skeleton } from "@/components/ui/skeleton";
import { WorkspacePreviewRow } from "./WorkspacePreviewRow";
import type { PendingRequest } from "./request-record";

export function WorkspacePreview({ requests, error, loading, disabled, search, onSelect, onCreate, visible, menu = false }: {
  requests: PendingRequest[]; error: string | null; loading: boolean; disabled: boolean; search?: string; onSelect: () => void; onCreate?: () => void; visible: boolean; menu?: boolean;
}) {
  const createButton = <button type="button" aria-label="Create workspace" data-focus-style="outline" disabled={disabled} onClick={onCreate} className="flex min-h-11 w-full appearance-none items-center gap-3 rounded-[10px] border-0 bg-transparent px-3 py-2 text-left text-sm font-medium text-(--link) hover:bg-(--control-hover) focus-visible:bg-(--control-hover) data-[highlighted]:bg-(--control-hover) focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-(--focus-ring) disabled:opacity-50"><span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-(--primary-soft)"><Plus size={16} aria-hidden="true" /></span>Create workspace</button>;
  return <div className="overflow-hidden rounded-2xl border border-(--edge) bg-(--surface) shadow-[0_12px_35px_var(--dialog-shadow)]">
    <div className="flex items-center justify-between border-b border-(--edge) px-4 py-3"><p className="text-sm font-semibold text-(--text)">Your workspaces</p>{!loading && !error ? <span className="text-xs tabular-nums text-(--muted)">{requests.length} {requests.length === 1 ? "workspace" : "workspaces"}</span> : null}</div>
    {loading ? <div role="status" aria-label="Loading workspaces" aria-busy="true" className="grid gap-3 px-2 py-3"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-4 w-1/2" /></div>
      : error ? <p className="px-2 py-3 text-sm text-(--warning-text)">Workspaces are temporarily unavailable.</p>
      : requests.length === 0 ? <p className="px-2 py-3 text-sm text-(--muted)">No workspaces yet.</p>
      : <ul role={menu ? "none" : undefined} className="m-0 grid max-h-72 list-none overflow-y-auto p-2">{requests.map(request => <WorkspacePreviewRow key={request.id} request={request} search={search} disabled={disabled} menu={menu} visible={visible} onSelect={onSelect} />)}</ul>}
    {onCreate && requests.length > 0 && !loading && !error ? <div className="border-t border-(--edge) p-2">{menu ? <DropdownMenu.Item asChild>{createButton}</DropdownMenu.Item> : createButton}</div> : null}
  </div>;
}
