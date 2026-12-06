import { withTimeout } from "./abort-signal.js";

/** Retry a read once on transient failures; each attempt has its own seven-second limit. */
export async function fetchRead(input: RequestInfo | URL, init: RequestInit = {}, fetcher: typeof fetch = fetch, readOnlyPost = false): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  if (!["GET", "HEAD", "OPTIONS"].includes(method) && !(readOnlyPost && method === "POST")) throw new Error("Only read requests can be retried.");
  const parent = init.signal ?? undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (parent?.aborted) throw parent.reason;
    try {
      const response = await fetcher(input, { ...init, signal: withTimeout(parent) });
      if (attempt === 0 && (response.status === 408 || response.status === 429 || response.status >= 500)) {
        void response.body?.cancel().catch(() => {});
        continue;
      }
      return response;
    } catch (error) {
      if (attempt === 1 || parent?.aborted) throw error;
    }
  }
  throw new Error("Read request failed.");
}
