import { useSyncExternalStore } from "react";

// Only controls the portal header link. The admin console verifies its HttpOnly cookie.
const storageKey = "partner-portal-admin-link-expires-at";

function readExpiry(): number {
  try {
    const expiry = Number(localStorage.getItem(storageKey));
    return Number.isSafeInteger(expiry) ? expiry : 0;
  } catch {
    return 0;
  }
}

export function rememberAdminLink(expiresAt: number | null) {
  try {
    if (expiresAt && Number.isSafeInteger(expiresAt) && expiresAt > Date.now()) {
      localStorage.setItem(storageKey, String(expiresAt));
    } else {
      localStorage.removeItem(storageKey);
    }
    window.dispatchEvent(new Event(storageKey));
  } catch {
    // Admin sign-in still works when browser storage is unavailable.
  }
}

function subscribe(onChange: () => void) {
  let timer: number | undefined;
  function refresh() {
    window.clearTimeout(timer);
    const remaining = readExpiry() - Date.now();
    if (remaining > 0) timer = window.setTimeout(refresh, Math.min(remaining, 2_147_483_647));
    onChange();
  }
  function onStorage(event: StorageEvent) {
    if (event.key === storageKey || event.key === null) refresh();
  }
  refresh();
  window.addEventListener("storage", onStorage);
  window.addEventListener(storageKey, refresh);
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(storageKey, refresh);
  };
}

export function useAdminLinkVisible() {
  return useSyncExternalStore(subscribe, () => readExpiry() > Date.now(), () => false);
}
