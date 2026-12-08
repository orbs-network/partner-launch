import type { StateStorage } from "zustand/middleware";

const memoryStorage = new Map<string, string>();
const failedWrites = new Set<string>();
let readable = true;

export const safeStorage: StateStorage = {
  getItem(key) {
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
    try {
      globalThis.localStorage.removeItem(key);
      failedWrites.delete(key);
      readable = true;
    } catch {
      failedWrites.add(key);
    }
  },
};

export function getStorageAvailable(): boolean {
  return readable && !failedWrites.size;
}
