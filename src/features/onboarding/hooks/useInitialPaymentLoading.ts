import { useState } from "react";

/** Only a page that opens on the payment step can show its initial skeleton. */
export function useInitialPaymentLoading(loading: boolean) {
  const [initial, setInitial] = useState(loading);
  if (initial && !loading) setInitial(false);
  return initial && loading;
}
