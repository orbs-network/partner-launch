import { useRef, useState } from "react";
import { useMountedRef } from "@/hooks/useMountedRef";
import { useOnboardingStore } from "../store";
import { PARTNER_STEP } from "../onboarding-steps";
import { validateAffiliateId } from "../affiliate-id";
import { useExistingAffiliate } from "./useExistingAffiliate";
import { useWalletRequests } from "@/features/pending-requests/wallet-requests-context";
import { workspaceHref } from "@/features/pending-requests/workspace-location";
import { useAccount, useConfig } from "wagmi";
import { getAccount } from "wagmi/actions";
import { useConnectModal } from "@rainbow-me/rainbowkit";

export function usePartnerAvailability(onNavigate: (target: number) => void) {
  const [checkingPartner, setCheckingPartner] = useState(false);
  const [partnerCheck, setPartnerCheck] = useState<{ id: string; kind: "taken" | "unavailable" | "existing" } | null>(null);
  const partnerCheckInFlight = useRef(false);
  const checkedPartnerRef = useRef<{ id: string; revision: number } | null>(null);
  const mounted = useMountedRef();
  const existing = useExistingAffiliate();
  const workspaces = useWalletRequests();
  const { isConnected, address } = useAccount();
  const config = useConfig();
  const { openConnectModal } = useConnectModal();
  async function checkPartnerAndContinue(id: string, revision: number, contact: string, target: number) {
    partnerCheckInFlight.current = true;
    setCheckingPartner(true);
    setPartnerCheck(null);
    try {
      if (!isConnected) {
        if (!openConnectModal) throw new Error("Wallet connection unavailable");
        openConnectModal();
        return;
      }
      const result = existing.isPending || existing.isError ? await existing.refetch() : existing;
      const current = useOnboardingStore.getState();
      if (!mounted.current || current.step !== PARTNER_STEP || current.partnerName !== id || current.revision !== revision || (current.contact ?? "") !== contact || getAccount(config).address?.toLowerCase() !== address?.toLowerCase()) return;
      if (result.isError) throw new Error("Affiliate lookup unavailable");
      if (result.data && result.data !== id) { setPartnerCheck({ id, kind: "existing" }); return; }
      if (result.data === id) {
        if (workspaces.loading || workspaces.error) throw new Error("Workspace lookup unavailable");
        const workspace = workspaces.requests.find(item => item.kind === "perps" && item.affiliateId?.toLowerCase() === id);
        if (workspace) { window.location.assign(workspaceHref(workspace)); return; }
        checkedPartnerRef.current = { id, revision };
        partnerCheckInFlight.current = false;
        onNavigate(target);
        return;
      }
      const response = await fetch(`/api/affiliate-availability?${new URLSearchParams({ id })}`, { signal: AbortSignal.timeout(15_000), cache: "no-store" });
      if (!response.ok) throw new Error("Affiliate ID availability unavailable");
      const data: unknown = await response.json();
      if (!data || typeof data !== "object" || !("affiliateId" in data) || data.affiliateId !== id || validateAffiliateId(id) || !("exists" in data) || typeof data.exists !== "boolean") throw new Error("Invalid affiliate ID response");
      const latest = useOnboardingStore.getState();
      if (!mounted.current || latest.step !== PARTNER_STEP || latest.partnerName !== id || latest.revision !== revision || (latest.contact ?? "") !== contact || getAccount(config).address?.toLowerCase() !== address?.toLowerCase()) return;
      if (data.exists) { setPartnerCheck({ id, kind: "taken" }); requestAnimationFrame(() => document.getElementById("partner-name")?.focus()); return; }
      checkedPartnerRef.current = { id, revision };
      partnerCheckInFlight.current = false;
      onNavigate(target);
    } catch {
      const current = useOnboardingStore.getState();
      if (mounted.current && current.step === PARTNER_STEP && current.partnerName === id && current.revision === revision)
        setPartnerCheck({ id, kind: "unavailable" });
    } finally {
      partnerCheckInFlight.current = false;
      if (mounted.current) setCheckingPartner(false);
    }
  }
  return { checkingPartner, partnerCheck, partnerCheckInFlight, checkedPartnerRef, checkPartnerAndContinue, existingAffiliateId: isConnected && !existing.isError ? existing.data : undefined };
}
