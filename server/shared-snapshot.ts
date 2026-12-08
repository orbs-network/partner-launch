/**
 * Share a public upstream result between concurrent requests and polls on one
 * function instance. Failures are dropped at once so the next request retries.
 * This is best effort: each instance keeps its own copy.
 */
export function sharedSnapshot<T>(ttlMs: number, maxEntries = 256) {
  const entries = new Map<string, { expires: number; value: Promise<T> }>();
  return (key: string, load: () => Promise<T>): Promise<T> => {
    const now = Date.now();
    for (const [id, entry] of entries) if (entry.expires <= now) entries.delete(id);
    const hit = entries.get(key);
    if (hit) return hit.value;
    const value = load();
    if (entries.size < maxEntries) {
      entries.set(key, { expires: now + ttlMs, value });
      value.catch(() => { if (entries.get(key)?.value === value) entries.delete(key); });
    }
    return value;
  };
}
