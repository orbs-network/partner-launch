import { useRef, useState } from "react";
import { useMountedRef } from "@/hooks/useMountedRef";
import { useOnboardingStore } from "../store";
import { PARTNER_STEP } from "../onboarding-steps";
import { validateAffiliateId } from "../affiliate-id";

export function usePartnerAvailability(onNavigate: (target: number) => void) {
  const [checkingPartner, setCheckingPartner] = useState(false);
  const [partnerCheck, setPartnerCheck] = useState<{ id: string; kind: "taken" | "unavailable" } | null>(null);
  const partnerCheckInFlight = useRef(false);
  const checkedPartnerRef = useRef<{ id: string; revision: number } | null>(null);
  const mounted = useMountedRef();
  async function checkPartnerAndContinue(id: string, revision: number, contact: string, target: number) {
    partnerCheckInFlight.current = true;
    setCheckingPartner(true);
    setPartnerCheck(null);
    try {
      const name = useOnboardingStore.getState().displayName;
      const response = await fetch(`/api/affiliate-availability?${new URLSearchParams({ name })}`, { signal: AbortSignal.timeout(15_000), cache: "no-store" });
      if (!response.ok) throw new Error("Affiliate ID availability unavailable");
      const data: unknown = await response.json();
      if (!data || typeof data !== "object" || !("affiliateId" in data) || typeof data.affiliateId !== "string" || validateAffiliateId(data.affiliateId)) throw new Error("Invalid affiliate ID response");
      const current = useOnboardingStore.getState();
      if (!mounted.current || current.step !== PARTNER_STEP || current.partnerName !== id || current.displayName !== name || current.revision !== revision || (current.contact ?? "") !== contact) return;
      current.setPartnerName(data.affiliateId);
      const updated = useOnboardingStore.getState();
      checkedPartnerRef.current = { id: updated.partnerName, revision: updated.revision };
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
  return { checkingPartner, partnerCheck, partnerCheckInFlight, checkedPartnerRef, checkPartnerAndContinue };
}
