import { useRouter } from "next/router";
import { useEffect } from "react";
import { PageSkeleton } from "@/components/ContentSkeleton";
import { SETUPS_PATH } from "@/config/routes";

export default function LegacyWorkspacesPage() {
  const router = useRouter();
  useEffect(() => {
    if (!router.isReady) return;
    // A document redirect could loop for browsers that cached the old /setups → /workspaces redirect.
    void router.replace(SETUPS_PATH + window.location.search + window.location.hash);
  }, [router]);

  return <PageSkeleton label="Loading your setups" />;
}
