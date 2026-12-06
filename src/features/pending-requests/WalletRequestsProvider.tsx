import { useMemo, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { walletRequestsOptions } from "./wallet-requests-query";
import { useAccount } from "wagmi";
import { WalletRequestsContext } from "./wallet-requests-context";

export function WalletRequestsProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const account = useAccount();
  const address = account.isConnected ? account.address ?? null : null;
  const options = walletRequestsOptions(address ?? "0x0000000000000000000000000000000000000000");
  const query = useQuery({
    ...options, enabled: !!address, retry: 1,
    // Recheck a cached empty list when switching back to a wallet.
    staleTime: query => query.state.data?.requests.length ? 120_000 : 0,
  });
  const checkingEmpty = !query.data?.requests.length && query.isFetching;
  const value = useMemo(() => ({
    address,
    requests: address ? query.data?.requests ?? [] : [],
    canCreateWorkspace: account.status === "connected" && !!address && query.isSuccess && !checkingEmpty && query.data.requests.length === 0,
    loading: !!address && (query.isPending || checkingEmpty),
    error: address && !query.data ? query.error?.message ?? null : null,
    refreshError: address && query.data ? query.error?.message ?? null : null,
    refresh: () => { void client.invalidateQueries({ queryKey: ["wallet-requests"] }); },
  }), [account.status, address, query.data, query.isSuccess, query.isPending, query.error, checkingEmpty, client]);
  return <WalletRequestsContext.Provider value={value}>{children}</WalletRequestsContext.Provider>;
}
