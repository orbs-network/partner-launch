import { useEffect, useRef } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { fetchEnabledChainIds, mockActivationStatus, type PartnerActivationStatus } from "../registry-status";
import type { SavedSetupRequestReceipt } from "../setup-request-receipt";
import { useMountedRef } from "./useMountedRef";
import { fetchAffiliateStatus, fetchApiAffiliateStatus, type AffiliateStatus } from "../affiliate-status";

interface RefreshAttempt {
  partnerId: string;
}

/** Callers supply only a receipt verified against its saved setup. */
export function useSetupRequestStatus(receipt?: SavedSetupRequestReceipt, chainIds: number[] = [], appUrl?: string, integrationMode?: "ui" | "api" | null) {
  const partnerId = receipt?.partnerId ?? null;
  const mounted = useMountedRef();
  const attemptRef = useRef<RefreshAttempt | null>(null);
  const status = useQuery<number[] | AffiliateStatus | PartnerActivationStatus, Error, PartnerActivationStatus>({
    queryKey: receipt?.notification === "telegram" ? receipt.affiliateId ? ["affiliate-activation", receipt.affiliateId, integrationMode, chainIds, integrationMode === "api" ? undefined : appUrl] : ["pending-request-registry", partnerId] : ["partner-activation-local-mock", partnerId],
    queryFn: receipt ? receipt.notification === "telegram" ? ({ signal }) => receipt.affiliateId ? integrationMode === "api" ? fetchApiAffiliateStatus(receipt.affiliateId, chainIds, signal) : fetchAffiliateStatus(receipt.affiliateId, appUrl, signal) : fetchEnabledChainIds(receipt.partnerId, signal) : () => mockActivationStatus(receipt.partnerId) : skipToken,
    select: data => Array.isArray(data) ? chainIds.length > 0 && chainIds.every(id => data.includes(id)) ? "active" : "unconfirmed" : typeof data === "object" ? data.active ? "active" : data.approved ? "approved" : "pending" : data,
    refetchInterval: receipt?.notification === "telegram" ? 60_000 : false,
    retry: 1,
    staleTime: 0,
  });
  useEffect(() => () => {
    const attempt = attemptRef.current;
    if (!attempt || attempt.partnerId !== partnerId) return;
    attemptRef.current = null;
  }, [partnerId]);

  function refresh() {
    if (!receipt || status.isFetching || !mounted.current) return;
    const previous = attemptRef.current;
    if (previous?.partnerId === receipt.partnerId) return;
    const attempt: RefreshAttempt = { partnerId: receipt.partnerId };
    attemptRef.current = attempt;
    function finish() {
      if (!mounted.current || attemptRef.current !== attempt) return;
      attemptRef.current = null;
    }
    // Feedback follows the real query; never prolong loading after it settles.
    void status.refetch().then(finish, finish);
  }

  const isRefreshing = status.isFetching;
  return { status, refresh, isRefreshing };
}
