import { withTimeout } from "./abort-signal.js";

const READ_ONLY_POST_TIMEOUT_MS = 15_000;

/**
 * Retry a read once on transient failures. GET attempts have a seven-second limit;
 * read-only POSTs get a longer limit and are not resent after a timeout or network
 * error, because the first attempt may already have used a one-time proof.
 * A 429 is returned as-is: retrying at once only adds load to a limited service.
 */
export async function fetchRead(input: RequestInfo | URL, init: RequestInit = {}, fetcher: typeof fetch = fetch, readOnlyPost = false): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  const get = method !== "POST";
  if (!["GET", "HEAD", "OPTIONS"].includes(method) && !(readOnlyPost && method === "POST")) throw new Error("Only read requests can be retried.");
  const parent = init.signal ?? undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (parent?.aborted) throw parent.reason;
    try {
      const response = await fetcher(input, { ...init, signal: get ? withTimeout(parent) : withTimeout(parent, READ_ONLY_POST_TIMEOUT_MS) });
      if (attempt === 0 && (response.status === 408 || response.status >= 500)) {
        void response.body?.cancel().catch(() => {});
        continue;
      }
      return response;
    } catch (error) {
      if (attempt === 1 || !get || parent?.aborted) throw error;
    }
  }
  throw new Error("Read request failed.");
}
