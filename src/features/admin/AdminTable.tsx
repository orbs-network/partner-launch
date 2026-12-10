import type { ComponentProps, ReactNode } from "react";
import { Tooltip } from "radix-ui";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { QueryRefreshButton } from "@/components/QueryRefreshButton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { ADMIN_PAGE_SIZE } from "./admin-workspace";

export function AdminTablePanel({ title, refreshScope, search, actions, children }: {
  title: string; refreshScope: readonly unknown[]; search: ReactNode; actions?: ReactNode; children: ReactNode;
}) {
  return <section aria-label={title} className="mt-6 min-w-0 overflow-hidden rounded-2xl border border-(--edge) bg-(--surface)">
    <header className="flex flex-wrap items-center gap-2 p-4 lg:p-5">
      <h2 className="mr-auto text-sm font-semibold">{title}</h2>
      {search}
      <QueryRefreshButton scope={refreshScope} label={`Refresh ${title.toLowerCase()}`} showText />
      {actions}
    </header>
    {children}
  </section>;
}

/** Both directories become two-column records below the desktop breakpoint. */
export function AdminTable({ label, columns, children }: { label: string; columns: readonly string[]; children: ReactNode }) {
  return <Tooltip.Provider delayDuration={150}><Table aria-label={label} className="block text-left lg:table lg:table-fixed">
    <TableHeader className="sr-only lg:not-sr-only lg:table-header-group">
      <TableRow className="bg-(--control-hover)">
        {columns.map(column => <TableHead key={column} scope="col" className="px-4 py-3 text-(--muted) first:w-[19%] nth-2:w-[14%]">{column}</TableHead>)}
      </TableRow>
    </TableHeader>
    <TableBody className="block lg:table-row-group">{children}</TableBody>
  </Table></Tooltip.Provider>;
}

export function AdminTableRow({ children }: { children: ReactNode }) {
  return <TableRow className="relative grid grid-cols-2 gap-x-4 gap-y-3 p-4 lg:table-row">{children}</TableRow>;
}

export function AdminTableCell({ label, className, children, ...props }: ComponentProps<"td"> & { label?: string }) {
  return <TableCell className={cn("min-w-0 p-0 lg:p-4", className)} {...props}>
    {label && <span aria-hidden="true" className="block text-(--muted) lg:hidden">{label}</span>}
    {children}
  </TableCell>;
}

export function AdminTablePagination({ label, page, count, hasMore, onPageChange }: {
  label: string; page: number; count: number; hasMore?: boolean; onPageChange: (page: number) => void;
}) {
  if (!page && !hasMore) return null;
  return <nav aria-label={label} className="flex items-center justify-between gap-2 border-t border-(--edge) px-4 py-2 text-sm text-(--muted)">
    <span>{count ? `${page * ADMIN_PAGE_SIZE + 1}–${page * ADMIN_PAGE_SIZE + count}` : `Page ${page + 1}`}</span>
    <div className="flex gap-1">
      <Button variant="ghost" size="sm" className="min-h-11 text-sm" disabled={!page} onClick={() => onPageChange(page - 1)}><ChevronLeft size={16} />Previous</Button>
      <Button variant="ghost" size="sm" className="min-h-11 text-sm" disabled={!hasMore} onClick={() => onPageChange(page + 1)}>Next<ChevronRight size={16} /></Button>
    </div>
  </nav>;
}
