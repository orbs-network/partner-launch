import { navigateWithinApp } from "@/hooks/useSearchLocation";
import { AdminDeposits } from "./AdminDeposits";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { ContentSkeleton } from "@/components/ContentSkeleton";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ADMIN_GOOGLE_DOMAIN } from "@/config/admin-google";
import { AdminWorkspaceDetails } from "./AdminWorkspaceDetails";
import { AdminWorkspaces } from "./AdminWorkspaces";
import { GoogleAdminButton } from "./GoogleAdminButton";
import { useAdminSession } from "./useAdminSession";
import { userErrorMessage } from "@/lib/error-message";

const navLinkClass = "inline-flex min-h-11 shrink-0 items-center gap-1 border-b-2 border-transparent px-3 text-sm font-medium text-(--muted) hover:text-(--link) aria-[current=page]:border-(--link) aria-[current=page]:text-(--link)";

export function AdminPage({ workspaceId, deposits }: { workspaceId?: string; deposits: boolean }) {
  const { session, auth } = useAdminSession();
  const current = session.isError ? undefined : session.data;

  return (
    <AppLayout showWallet={false}
      headerBrand={<span className="border-l border-(--edge) pl-2 text-sm font-semibold whitespace-nowrap sm:pl-3">Orbs admin</span>}
      headerNavigation={current?.email && <nav aria-label="Admin navigation" className="flex gap-1 max-md:order-last max-md:w-full md:mr-auto">
        {([["Setups", "/admin", !deposits], ["Deposits", "/admin/deposits", deposits]] as const).map(([label, path, active]) =>
          <a key={path} href={path} onClick={event => navigateWithinApp(event)} aria-current={active ? "page" : undefined}
            className={navLinkClass}>{label}</a>)}
        <a className={navLinkClass} href="https://ops-spot.vercel.app/partner-portal" target="_blank" rel="noopener noreferrer">
          Analytics<ArrowUpRight size={14} aria-hidden="true" />
        </a>
        <span title={current.email} className="ml-auto self-center truncate text-[13px] text-(--muted) md:hidden">{current.email}</span>
      </nav>}
      headerActions={current?.email && <div className="flex min-w-0 items-center gap-2">
        <span title={current.email} className="hidden truncate text-[13px] text-(--muted) md:inline">{current.email}</span>
        <Button size="sm" variant="secondary" className="min-h-11 rounded-xl text-sm" disabled={auth.isPending} onClick={() => auth.mutate(null)}>Sign out</Button>
      </div>}>
      <main id="main" className="mx-auto flex w-full max-w-[1248px] flex-1 flex-col px-4 py-5 md:px-6 md:py-8">
        {current?.email ? (
          <>
            <h1 className="sr-only">Orbs admin</h1>
            {auth.error && <p role="alert" className="mt-4 text-sm text-(--error-text)">{userErrorMessage(auth.error, "Sign-in failed. Try again.")}</p>}
            {auth.isPending ? <div className="mt-6"><ContentSkeleton label="Signing out" /></div> : deposits ? <AdminDeposits key={current.email} email={current.email} /> : workspaceId ? <AdminWorkspaceDetails key={workspaceId} id={workspaceId} email={current.email} /> : <AdminWorkspaces key={current.email} email={current.email} />}
          </>
        ) : (
          <div className="grid flex-1 place-items-center py-8">
            <section aria-labelledby="admin-title" className="grid w-full max-w-[480px] justify-items-center rounded-[28px] border border-(--panel-border) bg-(--surface) px-6 py-10 text-center shadow-[0_12px_48px_var(--card-shadow)] sm:px-12 sm:py-12">
              <div className="mb-5 grid size-14 place-items-center rounded-[18px] bg-(--primary-soft) text-(--link)">
                <ShieldCheck size={28} strokeWidth={1.65} aria-hidden="true" />
              </div>
              <h1 id="admin-title" className="text-3xl font-semibold tracking-tight sm:text-4xl">Partner admin</h1>
              <p className="mt-3 max-w-xs text-pretty text-[15px] leading-relaxed text-(--secondary-text)">
                Sign in with your @{ADMIN_GOOGLE_DOMAIN} Google Workspace account to manage partner workspaces.
              </p>
              <div className="mt-7 grid w-full justify-items-center gap-3">
                {session.isError ? <>
                  <p role="alert" className="text-sm text-(--error-text)">{userErrorMessage(session.error, "Couldn’t check your admin session. Try again.")}</p>
                  <Button onClick={() => void session.refetch()}>Try again</Button>
                </> : session.isPending || auth.isPending ? (
                  <div role="status" aria-label="Checking admin access" aria-busy="true"><Skeleton className="h-[51px] w-52 rounded-[19px]" /></div>
                ) : current?.email === null ? <GoogleAdminButton nonce={current.nonce} onCredential={auth.mutate} />
                  : null}
                {auth.error && <p role="alert" className="text-sm text-(--error-text)">{userErrorMessage(auth.error, "Sign-in failed. Try again.")}</p>}
              </div>
            </section>
          </div>
        )}
      </main>
    </AppLayout>
  );
}
