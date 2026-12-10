import { SETUPS_PATH } from "@/config/routes";
import { useWorkspaceSuggestion } from "./useWorkspaceSuggestion";
import type { LaunchProduct } from "../onboarding/pending-product-launch";
import { ChevronDown, Inbox } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useWalletRequests } from "./wallet-requests-context";
import { useSearchLocation } from "@/hooks/useSearchLocation";
import { WorkspacePreview } from "./WorkspacePreview";
import { isReviewOnlyPerps } from "./request-record";

// The header is remounted when opening the dashboard. Keep the preview closed
// until the pointer leaves, even if the new header appears under the cursor.
let suppressPreview = false;

/**
 * The single entry point to the My setups page: a header pill matching the wallet chip, shown once a wallet is
 * connected. The badge shows the total number of saved setups; phones show the icon with the badge.
 */
export function HeaderPendingRequestsButton({ active, onOpen, onCreate, disabled = false }: { active: boolean; onOpen: () => void; onCreate: (product?: LaunchProduct) => void; disabled?: boolean }) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [previewMotion, setPreviewMotion] = useState(false);
  const [mobileMotion, setMobileMotion] = useState(false);
  const search = useSearchLocation();
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const root = useRef<HTMLDivElement>(null);
  function cancelClose() { if (closeTimer.current !== null) { clearTimeout(closeTimer.current); closeTimer.current = null; } }
  function closePreview() { cancelClose(); setPreviewOpen(false); }
  useEffect(() => () => cancelClose(), []);
  const { requests, error, address, loading, canCreateWorkspace } = useWalletRequests();
  const suggestion = useWorkspaceSuggestion();
  const showCreate = !!suggestion || (active && canCreateWorkspace());
  function startSetup() {
    suppressPreview = true;
    closePreview();
    setMobileOpen(false);
    onCreate(suggestion?.product);
  }
  const spot = requests.filter(request => request.kind === "spot");
  const pending = spot.filter(request => request.status === "pending").length;
  const reviewCounts = spot.length ? `, ${pending} Spot pending, ${spot.length - pending} Spot approved` : "";
  const perpsPending = requests.filter(isReviewOnlyPerps).length;
  useEffect(() => {
    function releasePreview(event: PointerEvent) {
      if (event.pointerType !== "mouse" || !suppressPreview) return;
      const target = document.elementFromPoint(event.clientX, event.clientY);
      if (!target?.closest("[data-setups-preview]")) suppressPreview = false;
    }
    window.addEventListener("pointermove", releasePreview);
    return () => window.removeEventListener("pointermove", releasePreview);
  }, []);
  // Visitors connect with the header's Connect wallet button first; My setups appears once connected.
  if (!address) return null;
  return (
    <><div ref={root} data-setups-preview className="relative" onPointerEnter={event => { if (event.pointerType === "mouse") { setPreviewMotion(true); cancelClose(); if (!suppressPreview) setPreviewOpen(true); } }} onPointerLeave={event => { if (event.pointerType === "mouse") { cancelClose(); closeTimer.current = setTimeout(() => { closeTimer.current = null; if (!root.current?.contains(document.activeElement)) setPreviewOpen(false); }, 150); } }} onFocus={event => { if (!event.currentTarget.matches(":hover")) setPreviewMotion(false); cancelClose(); if (!suppressPreview) setPreviewOpen(true); }} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) { setPreviewMotion(false); closePreview(); } }} onKeyDown={event => { if (event.key === "Escape") { setPreviewMotion(false); closePreview(); } }}>
    <Button asChild
      className="relative h-11 min-h-11 gap-2 rounded-full border-0 px-[15px] py-2.5 text-[13px] font-medium max-[767px]:size-11 max-[767px]:min-h-11 max-[767px]:p-0 max-[720px]:min-h-11 max-[720px]:p-0">
      <a href={SETUPS_PATH} onClick={event => { if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); if (disabled) return; suppressPreview = event.detail !== 0; closePreview(); onOpen(); }} aria-current={active ? "page" : undefined}
      aria-disabled={disabled || undefined}
      aria-label={error ? "My setups: check saved requests" : `My setups, ${requests.length} total${reviewCounts}${perpsPending ? `, ${perpsPending} Perps pending` : ""}`}
      >
      <Inbox size={16} aria-hidden="true" />
      <span className="max-[767px]:sr-only">My setups</span>
      {requests.length ? <span aria-hidden="true" className="flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1.5 text-[11px] leading-none font-semibold text-primary tabular-nums max-[767px]:absolute max-[767px]:-top-1 max-[767px]:-right-1 max-[767px]:h-[18px] max-[767px]:min-w-[18px] max-[767px]:px-1">{requests.length}</span> : null}
      {error ? <span aria-hidden="true" className="size-2 rounded-full bg-(--status-danger) ring-1 ring-white max-[767px]:absolute max-[767px]:top-1.5 max-[767px]:right-1.5" /> : null}
      </a>
    </Button>
    <div aria-hidden={!previewOpen} inert={!previewOpen} className={`absolute top-full right-0 z-50 hidden w-96 max-w-[calc(100vw-32px)] origin-top-right pt-2 md:block ${previewMotion ? "motion-safe:transition-[opacity,transform,visibility] motion-safe:duration-150 motion-safe:ease-[var(--ease-out)]" : ""} ${previewOpen ? "visible translate-y-0 scale-100 opacity-100" : "invisible pointer-events-none -translate-y-1 scale-[0.98] opacity-0"}`}>
      <WorkspacePreview requests={requests} error={error} loading={loading} disabled={disabled} visible={previewOpen} search={active ? search : undefined} onSelect={() => { suppressPreview = true; closePreview(); }} createLabel={suggestion?.label} onCreate={showCreate ? startSetup : undefined} />
    </div>
    </div>
    {active && requests.length > 0 ? <DropdownMenu.Root open={mobileOpen} onOpenChange={setMobileOpen}>
      <DropdownMenu.Trigger asChild><Button type="button" variant="ghost" disabled={disabled} aria-label="Switch setup" onPointerDown={() => setMobileMotion(true)} onKeyDown={() => setMobileMotion(false)} className="hidden size-11 min-h-11 rounded-[15px] p-0 max-md:inline-flex max-[720px]:p-0">
        <ChevronDown size={18} aria-hidden="true" />
      </Button></DropdownMenu.Trigger>
      <DropdownMenu.Portal><DropdownMenu.Content align="end" sideOffset={8} collisionPadding={12} className={`z-50 w-96 max-w-[calc(100vw-24px)] origin-(--radix-dropdown-menu-content-transform-origin) outline-none ${mobileMotion ? "motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0 motion-safe:data-[state=open]:zoom-in-95 motion-safe:data-[state=closed]:animate-out motion-safe:data-[state=closed]:fade-out-0 motion-safe:data-[state=closed]:zoom-out-95 motion-safe:duration-150 motion-safe:ease-[var(--ease-out)]" : ""}`} aria-label="Choose setup">
        <WorkspacePreview requests={requests} error={error} loading={loading} disabled={disabled} visible={mobileOpen} search={search} onSelect={() => setMobileOpen(false)} createLabel={suggestion?.label} onCreate={showCreate ? startSetup : undefined} menu />
      </DropdownMenu.Content></DropdownMenu.Portal>
    </DropdownMenu.Root> : null}</>
  );
}
