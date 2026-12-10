import { useMemo, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { walletRequestsOptions } from "./wallet-requests-query";
import { useAccount } from "wagmi";
import { WalletRequestsContext } from "./wallet-requests-context";
import { isReviewOnlyPerps, type PendingRequest } from "./request-record";
import { userErrorMessage } from "@/lib/error-message";

export function WalletRequestsProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const account = useAccount();
  const address = account.isConnected ? account.address ?? null : null;
  const options = walletRequestsOptions(address ?? "0x0000000000000000000000000000000000000000");
  const query = useQuery({ ...options, enabled: !!address,
    refetchInterval: current => current.state.data?.requests.some(request => request.deliveryPending || (request.kind === "spot" && request.status === "pending")) ? 60_000 : false,
  });
  const checkingEmpty = !query.data?.requests.length && query.isFetching;
  const value = useMemo(() => {
    const requests = address ? query.data?.requests ?? [] : [];
    const workspaceFor = (product: PendingRequest["kind"]) =>
      requests.find(request => request.kind === product && !isReviewOnlyPerps(request));
    const ready = account.status === "connected" && !!address && query.isSuccess && !checkingEmpty;
    return {
      address,
      requests,
      workspaceFor,
      canCreateWorkspace: (product?: PendingRequest["kind"]) =>
        ready && (product ? !workspaceFor(product) : !workspaceFor("perps") || !workspaceFor("spot")),
      loading: !!address && (query.isPending || checkingEmpty),
      error: address && !query.data && query.error ? userErrorMessage(query.error, "Couldn’t load your workspaces. Try again.") : null,
      refreshError: address && query.data && query.error ? userErrorMessage(query.error, "Couldn’t refresh your workspaces. Try again.") : null,
      refresh: () => { if (address) void client.refetchQueries({ queryKey: walletRequestsOptions(address).queryKey, exact: true }, { cancelRefetch: false }); },
    };
  }, [account.status, address, query.data, query.isSuccess, query.isPending, query.error, checkingEmpty, client]);
  return <WalletRequestsContext.Provider value={value}>{children}</WalletRequestsContext.Provider>;
}
