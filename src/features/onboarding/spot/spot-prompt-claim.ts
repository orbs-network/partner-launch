// IndexedDB serializes these read/write transactions across tabs. Only the tab
// that consumes the prepared claim may dispatch the wallet request.
type Action = "read" | "prepare" | "consume";
let database: Promise<IDBDatabase> | undefined;
const ephemeral = new Map<string, string>();

function openDatabase() {
  if (!database) database = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("partner-portal-spot-prompts", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("claims");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
  return database;
}

export async function spotPromptClaim(key: string, action: Action, expected?: string): Promise<string | undefined> {
  let db: IDBDatabase;
  try { db = await openDatabase(); }
  catch {
    // A storage-disabled tab still owns a unique prompt, scoped to its lifetime.
    const prior = ephemeral.get(key);
    if (action === "read") return prior;
    if (action === "consume") {
      if (!prior || prior !== expected) return;
      ephemeral.delete(key);
      return prior;
    }
    const token = prior ?? crypto.randomUUID();
    ephemeral.set(key, token);
    return token;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction("claims", action === "read" ? "readonly" : "readwrite");
    const store = tx.objectStore("claims");
    const request = store.get(key);
    let result: string | undefined;
    request.onsuccess = () => {
      const prior = request.result as string | undefined;
      if (action === "prepare") {
        result = prior ?? crypto.randomUUID();
        if (!prior) store.put(result, key);
      } else if (action === "read") result = prior;
      else if (prior && prior === expected) {
        store.delete(key);
        result = prior;
      }
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error ?? new Error("Couldn’t save the wallet prompt. Check your payment before retrying."));
  });
}
