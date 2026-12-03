import { API_TIMEOUT_MS } from "../config/api-timeout.js";

/** Combine cancellation and a timeout on browsers without AbortSignal.any. */
export function withTimeout(signal?: AbortSignal, milliseconds = API_TIMEOUT_MS): AbortSignal {
  const timeout = AbortSignal.timeout(milliseconds);
  if (!signal) return timeout;
  if (typeof AbortSignal.any === "function") return AbortSignal.any([signal, timeout]);
  const controller = new AbortController();
  const abort = (source: AbortSignal) => {
    controller.abort(source.reason);
    signal.removeEventListener("abort", onSignal);
    timeout.removeEventListener("abort", onTimeout);
  };
  const onSignal = () => abort(signal);
  const onTimeout = () => abort(timeout);
  if (signal.aborted) onSignal();
  else { signal.addEventListener("abort", onSignal, { once: true }); timeout.addEventListener("abort", onTimeout, { once: true }); }
  return controller.signal;
}
