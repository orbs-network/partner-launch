import { MutationCache, QueryCache } from "@tanstack/react-query";
import { startOperation, trackEvent } from "./analytics";
import { errorFields } from "./event-fields";

const queryNames = new Set([
  "admin-workspaces", "google-admin-session", "analytics", "chain-collateral", "deposit-step", "dex-changes",
  "existing-perps-affiliate", "onboarding", "perps-affiliate-analytics", "perps-public-analytics",
  "perps-deposit-preflight", "perps-deposit-target", "perps-deposits", "perps-registration-target",
  "perps-website-approval", "platform-interest-24h", "recover-perps-deposit", "spot-analytics",
  "spot-app-id-availability", "spot-config-status", "spot-deployment-fee", "spot-partner-adapters",
  "spot-wallet-payments", "wallet-login-restore", "wallet-requests",
]);
const walletActions = new Set(["connect", "reconnect", "disconnect", "switchChain", "signMessage", "signTypedData"]);
const setupActions = new Set(["create-perps-workspace", "create-spot-workspace", "edit-workspace", "cancel-workspace", "admin-session", "admin-review"]);

export function telemetryCaches() {
  const attempts = new WeakMap<object, ReturnType<typeof startOperation>>();
  return {
    queryCache: new QueryCache({ onError(error, query) {
      const name = query.queryKey[0];
      trackEvent("query-failed", "query", { stage: typeof name === "string" && queryNames.has(name) ? name : "other", ...errorFields(error) }, "failed");
    } }),
    mutationCache: new MutationCache({
      onMutate(_, mutation) {
        const name = mutation.options.mutationKey?.[0];
        if (typeof name !== "string") return;
        if (walletActions.has(name)) attempts.set(mutation, startOperation(name, "wallet"));
        else if (setupActions.has(name)) attempts.set(mutation, startOperation(name, "setup"));
      },
      onSettled(_, error, _variables, _context, mutation) {
        const attempt = attempts.get(mutation);
        if (!attempt) return;
        if (error) attempt.failure(error);
        else attempt.success();
        attempts.delete(mutation);
      },
    }),
  };
}
