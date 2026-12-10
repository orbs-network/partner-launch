import { SPOT_ONBOARDING_ENABLED } from "@/config/spot-onboarding";
import { useWalletRequests } from "./wallet-requests-context";

export function useWorkspaceSuggestion() {
  const { requests, canCreateWorkspace } = useWalletRequests();
  const hasSpot = requests.some(request => request.kind === "spot");
  const hasPerps = requests.some(request => request.kind === "perps");
  if (hasSpot && !hasPerps && canCreateWorkspace("perps")) return { product: "perps", label: "Create a Perps DEX" } as const;
  if (hasPerps && !hasSpot && SPOT_ONBOARDING_ENABLED && canCreateWorkspace("spot")) return { product: "spot", label: "Create a Spot DEX" } as const;
}
