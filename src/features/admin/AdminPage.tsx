import { useConnectModal } from "@rainbow-me/rainbowkit";
import { ArrowLeft } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { ContentSkeleton } from "@/components/ContentSkeleton";
import { Button } from "@/components/ui/button";
import { navigateWithinApp } from "@/hooks/useSearchLocation";
import { AdminDexChanges } from "./AdminDexChanges";
import { useAdminSession } from "./useAdminSession";

export function AdminPage() {
  const { openConnectModal } = useConnectModal();
  const { connected, needsSignIn, signIn, signingIn, loading, error, retry } = useAdminSession();
  return <AppLayout hideDisconnectedWallet homeDisabled={signingIn}><main id="main" className="mx-auto w-[min(900px,calc(100%-40px))] flex-1 py-10 max-[720px]:w-[calc(100%-24px)] max-[720px]:py-6">
    <a href="/" onClick={navigateWithinApp} className="inline-flex min-h-11 items-center gap-2 text-sm text-(--link) hover:underline"><ArrowLeft size={16} aria-hidden="true" /> Back to setup</a>
    <h1 className="mt-4 text-3xl font-semibold tracking-tight">Admin</h1>
    <p className="mt-2 text-sm text-(--muted)">Sign in with an authorized wallet to manage DEX changes.</p>
    {error ? <div role="alert" className="mt-4 rounded-xl border border-(--warning-border) bg-(--warning-bg) p-3 text-sm text-(--warning-text)">{error} <Button type="button" variant="ghost" size="sm" onClick={retry} className="min-h-11">Try again</Button></div> : null}
    {!connected ? <Button type="button" className="mt-6" disabled={!openConnectModal} onClick={openConnectModal}>Connect admin wallet</Button>
      : needsSignIn ? <Button type="button" className="mt-6" disabled={signingIn} onClick={() => void signIn()}>{signingIn ? "Check your wallet…" : "Sign in as admin"}</Button>
      : loading ? <div className="mt-6"><ContentSkeleton label="Loading admin access" /></div> : !error ? <AdminDexChanges /> : null}
  </main></AppLayout>;
}
