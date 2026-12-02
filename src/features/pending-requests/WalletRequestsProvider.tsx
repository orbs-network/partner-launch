import { useMemo, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { walletRequestsOptions } from "./wallet-requests-query";
import { useAccount } from "wagmi";
import { WalletRequestsContext } from "./wallet-requests-context";

export function WalletRequestsProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const account = useAccount();
  const address = account.isConnected ? account.address ?? null : null;
  const query = useQuery({
    ...walletRequestsOptions(address ?? "0x0000000000000000000000000000000000000000"), enabled: !!address, retry: false, refetchInterval: 30_000,
  });
  const value = useMemo(() => ({ requests: address ? query.data?.requests ?? [] : [], hasPerpsWorkspace: !!address && !!query.data?.perpsIds.length, error: address && !query.data ? query.error?.message ?? null : null, refreshError: address && query.data ? query.error?.message ?? null : null, address,
    loading: !!address && query.isPending, refresh: () => { void client.invalidateQueries({ queryKey: ["wallet-requests"] }); } }), [address, query.data, query.error, query.isPending, client]);
  return <WalletRequestsContext.Provider value={value}>{children}</WalletRequestsContext.Provider>;
}
