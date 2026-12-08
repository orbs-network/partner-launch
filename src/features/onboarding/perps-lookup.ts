import { withTimeout } from "../../lib/abort-signal.js";

const MAX_RETRIES = 3;
const ATTEMPT_TIMEOUT_MS = 20_000;

function waitForRetry(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal?.throwIfAborted();
    function cancel() {
      clearTimeout(timer);
      reject(signal?.reason);
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", cancel);
      resolve();
    }, ms);
    signal?.addEventListener("abort", cancel, { once: true });
  });
}

/** The deadline covers reading the response body as well as waiting for headers. */
export async function readPerpsLookup(url: string, message: string, signal?: AbortSignal): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted();
    const deadline = withTimeout(signal, ATTEMPT_TIMEOUT_MS);
    try {
      const response = await fetch(url, { cache: "no-store", signal: deadline });
      if (response.ok) return await response.json();
      if (attempt === MAX_RETRIES || ![408, 502, 503, 504].includes(response.status)) throw new Error(message);
      void response.body?.cancel().catch(() => {});
    } catch (error) {
      signal?.throwIfAborted();
      if (attempt === MAX_RETRIES || deadline.reason?.name !== "TimeoutError") throw error;
    }
    await waitForRetry(500 * 2 ** attempt, signal);
  }
}
