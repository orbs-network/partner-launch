import { useRef, useState } from "react";
import { useMountedRef } from "@/hooks/useMountedRef";
import { useOnboardingStore } from "../store";
import { PARTNER_STEP } from "../onboarding-steps";
import { generateLocalTestPartnerId, isLocalTestPartner } from "../local-test-partner";
import { fetchPartnerRegistryStatus } from "../registry-status";

export function usePartnerAvailability(onNavigate: (target: number) => void, setSubmitted: (value: boolean) => void) {
  const [checkingPartner, setCheckingPartner] = useState(false);
  const [partnerCheck, setPartnerCheck] = useState<{ id: string; kind: "taken" | "unavailable" } | null>(null);
  const partnerCheckInFlight = useRef(false);
  const checkedPartnerRef = useRef<{ id: string; revision: number } | null>(null);
  const mounted = useMountedRef();
  async function checkPartnerAndContinue(id: string, revision: number, contact: string, target: number) {
    if (isLocalTestPartner(id) || (isLocalTestPartner("test") && /^test-[a-f0-9]{16}$/.test(id))) {
      const current = useOnboardingStore.getState();
      if (isLocalTestPartner(id)) current.setPartnerName(generateLocalTestPartnerId("perps"));
      const updated = useOnboardingStore.getState();
      checkedPartnerRef.current = { id: updated.partnerName, revision: updated.revision };
      setPartnerCheck(null);
      onNavigate(target);
      return;
    }
    partnerCheckInFlight.current = true;
    setCheckingPartner(true);
    setPartnerCheck(null);
    try {
      const { exists } = await fetchPartnerRegistryStatus(id, AbortSignal.timeout(8000), true);
      const current = useOnboardingStore.getState();
      if (!mounted.current || current.step !== PARTNER_STEP || current.partnerName !== id || current.revision !== revision || (current.contact ?? "") !== contact) return;
      if (exists) {
        setSubmitted(true);
        setPartnerCheck({ id, kind: "taken" });
        requestAnimationFrame(() => document.getElementById(current.launchPath === "api" ? "app-id" : "partner-name")?.focus());
      } else {
        checkedPartnerRef.current = { id, revision };
        partnerCheckInFlight.current = false;
        onNavigate(target);
      }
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
