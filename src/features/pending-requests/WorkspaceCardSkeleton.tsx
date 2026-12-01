import { Skeleton } from "@/components/ui/skeleton";

export function WorkspaceCardSkeleton({ label = "Loading workspace" }: { label?: string }) {
  return <div role="status" aria-label={label} aria-busy="true" className="overflow-hidden rounded-[22px] border border-(--edge) bg-(--surface)">
    <div className="px-6 py-6 max-[480px]:px-4"><div className="grid grid-cols-2 gap-5 sm:grid-cols-3">{[0, 1, 2, 3, 4].map(i => <div key={i} className="grid gap-2"><Skeleton className="h-3 w-20" /><Skeleton className="h-4 w-28 max-w-full" /></div>)}</div><div className="mt-6 grid grid-cols-1 gap-5 border-t border-(--edge) pt-5 sm:grid-cols-2">{[0, 1].map(i => <div key={i} className="grid gap-2"><Skeleton className="h-3 w-24 max-w-full" /><Skeleton className="h-4 w-32 max-w-full" /></div>)}</div></div>
    <div className="flex gap-2 border-t border-(--edge) px-6 py-4 max-[480px]:px-4"><Skeleton className="h-11 w-32 rounded-xl" /><Skeleton className="h-11 w-28 rounded-xl" /></div>
  </div>;
}
