import { useSyncExternalStore, type MouseEvent } from "react";

function subscribe(callback: () => void) {
  window.addEventListener("popstate", callback);
  return () => window.removeEventListener("popstate", callback);
}

export function useSearchLocation() {
  return useSyncExternalStore(subscribe, () => window.location.search, () => "");
}

export function usePathLocation() {
  return useSyncExternalStore(subscribe, () => window.location.pathname, () => "/");
}

/** Preserve native new-tab links while navigating ordinary clicks within the app. */
export function navigateWithinApp(event: MouseEvent<HTMLAnchorElement>) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  window.history.pushState(null, "", event.currentTarget.href);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

/** Replace one query parameter in place (no new history entry) and notify location subscribers. */
export function replaceSearchParam(key: string, value: string | null) {
  const url = new URL(window.location.href);
  if (value === null) url.searchParams.delete(key);
  else url.searchParams.set(key, value);
  window.history.replaceState(window.history.state, "", url);
  window.dispatchEvent(new PopStateEvent("popstate"));
}
