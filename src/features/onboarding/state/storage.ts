import { mockMode } from "@/features/onboarding/mock/mode";
import type { StateStorage } from "zustand/middleware";

const memoryStorage = new Map<string, string>();
const failedWrites = new Set<string>();
let readable = true;

export const safeStorage = {
  getItem(key) {
    if (mockMode) return memoryStorage.get(key) ?? null;
    try {
      const stored = globalThis.localStorage.getItem(key);
      readable = true;
      // A failed write is still the latest edit in this tab. Otherwise storage
      // is authoritative, including when another tab has removed the key.
      if (failedWrites.has(key)) return memoryStorage.get(key) ?? null;
      if (stored === null) memoryStorage.delete(key);
      else memoryStorage.set(key, stored);
      return stored;
    } catch {
      readable = false;
      return memoryStorage.get(key) ?? null;
    }
  },
  setItem(key, value) {
    memoryStorage.set(key, value);
    if (mockMode) return;
    try {
      globalThis.localStorage.setItem(key, value);
      failedWrites.delete(key);
      readable = true;
    } catch {
      failedWrites.add(key);
    }
  },
  removeItem(key) {
    memoryStorage.delete(key);
    if (mockMode) return;
    try {
      globalThis.localStorage.removeItem(key);
      failedWrites.delete(key);
      readable = true;
    } catch {
      failedWrites.add(key);
    }
  },
} satisfies StateStorage;

export function moveStoredItemIfAbsent(from: string, to: string): boolean {
  const value = safeStorage.getItem(from);
  if (value === null || safeStorage.getItem(to) !== null) return false;
  safeStorage.setItem(to, value);
  if (failedWrites.has(to)) {
    try {
      if (globalThis.localStorage.getItem(from) !== null) {
        // Quota prevented the copy. Keep the durable source as the only draft.
        memoryStorage.delete(to);
        failedWrites.delete(to);
        return false;
      }
    } catch { /* When storage is unavailable, move the tab's in-memory draft. */ }
  }
  safeStorage.removeItem(from);
  return true;
}

export function getStorageAvailable(): boolean {
  return readable && !failedWrites.size;
}
