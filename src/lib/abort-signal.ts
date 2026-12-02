/** Combine cancellation and a timeout on browsers without AbortSignal.any. */
export function withTimeout(signal: AbortSignal, milliseconds: number): AbortSignal {
  const timeout = AbortSignal.timeout(milliseconds);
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
