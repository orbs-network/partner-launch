import { createContext, useContext } from "react";
import type { PendingRequest } from "./request-record";

export interface WalletRequests {
  requests: PendingRequest[];
  workspaceFor: (product: PendingRequest["kind"]) => PendingRequest | undefined;
  canCreateWorkspace: (product?: PendingRequest["kind"]) => boolean;
  error: string | null;
  refreshError: string | null;
  address: `0x${string}` | null;
  loading: boolean;
  refresh: () => void;
}

export const WalletRequestsContext = createContext<WalletRequests>({
  requests: [],
  workspaceFor: () => undefined,
  canCreateWorkspace: () => false,
  error: null,
  refreshError: null,
  address: null,
  loading: false,
  refresh: () => {},
});

export function useWalletRequests() { return useContext(WalletRequestsContext); }
