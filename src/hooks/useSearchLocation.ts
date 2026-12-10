import { useSyncExternalStore, type MouseEvent } from "react";

function subscribe(callback: () => void) {
  window.addEventListener("popstate", callback);
  return () => window.removeEventListener("popstate", callback);
}

export function useSearchLocation() {
  return useSyncExternalStore(subscribe, () => window.location.search, () => "");
}

export function usePathLocation(serverPath = "/") {
  return useSyncExternalStore(subscribe, () => window.location.pathname, () => serverPath);
}

/** Preserve native new-tab links while navigating ordinary clicks within the app. */
export function isPlainLinkClick(event: MouseEvent<HTMLAnchorElement>) {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

export function navigateWithinApp(event: MouseEvent<HTMLAnchorElement>, state: object = {}) {
  if (!isPlainLinkClick(event)) return;
  event.preventDefault();
  window.history.pushState(state, "", event.currentTarget.href);
  window.dispatchEvent(new PopStateEvent("popstate", { state }));
}

/** Replace one query parameter in place (no new history entry) and notify location subscribers. */
export function replaceSearchParam(key: string, value: string | null) {
  const url = new URL(window.location.href);
  if (value === null) url.searchParams.delete(key);
  else url.searchParams.set(key, value);
  window.history.replaceState(window.history.state, "", url);
  // A portal-owned query update should notify subscribers without triggering a Next page transition.
  window.dispatchEvent(new PopStateEvent("popstate", { state: {} }));
}
