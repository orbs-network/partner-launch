import { ShieldCheck } from "lucide-react";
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

export function AdminPage({ workspaceId }: { workspaceId?: string }) {
  const { session, auth } = useAdminSession();
  const current = session.isError ? undefined : session.data;

  return (
    <AppLayout showWallet={false}>
      <main id="main" className="mx-auto flex w-full max-w-[1248px] flex-1 flex-col px-4 py-5 md:px-6 md:py-8">
        {current?.email ? (
          <>
            <header className="mt-5 flex flex-wrap items-center justify-between gap-4 border-b border-(--edge) pb-6">
              <h1 className={workspaceId ? "text-3xl font-semibold tracking-tight md:text-4xl" : "text-sm font-semibold"}>Partner admin</h1>
              <div className="flex max-w-full flex-wrap items-center gap-x-4 gap-y-2 text-sm text-(--muted)">
                <span className="[overflow-wrap:anywhere]">{current.email}</span>
                <Button size="sm" variant="secondary" className="min-h-11 rounded-xl text-sm" disabled={auth.isPending} onClick={() => auth.mutate(null)}>Sign out</Button>
              </div>
            </header>
            {auth.error && <p role="alert" className="mt-4 text-sm text-(--error-text)">{userErrorMessage(auth.error, "Sign-in failed. Try again.")}</p>}
            {auth.isPending ? <div className="mt-6"><ContentSkeleton label="Signing out" /></div> : workspaceId ? <AdminWorkspaceDetails key={workspaceId} id={workspaceId} email={current.email} /> : <AdminWorkspaces key={current.email} email={current.email} />}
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
