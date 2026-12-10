import { telemetryCaches } from "@/lib/telemetry/query-cache";
import { trackWallet } from "@/lib/telemetry/analytics";
import { useEffect, useState, type ReactNode } from "react";
import { useAccount, WagmiProvider } from "wagmi";
import { getEnsNameQueryKey } from "wagmi/query";
import { mainnet } from "viem/chains";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  RainbowKitProvider,
  lightTheme,
  darkTheme,
} from "@rainbow-me/rainbowkit";
import { useTheme } from "./theme-context";
import { restoreWalletSession, wagmiConfig } from "../config/wagmi";
import "@rainbow-me/rainbowkit/styles.css";

const walletThemeOptions = {
  accentColor: "#3346f2",
  accentColorForeground: "#ffffff",
  borderRadius: "large" as const,
  fontStack: "system" as const,
};
// The wallet sheet keeps the narrower system font: Montserrat makes wallet names overlap on phones.
const walletLightTheme = lightTheme(walletThemeOptions);
const walletDarkTheme = darkTheme({ ...walletThemeOptions, accentColor: "#5364eb", accentColorForeground: "#ffffff" });

function WalletThemeProvider({ children }: { children: ReactNode }) {
  const { resolvedTheme } = useTheme();
  const { address, chainId, connector, status } = useAccount();
  useEffect(() => {
    if (status === "connected") trackWallet(address, chainId, connector?.type);
    else if (status === "disconnected") trackWallet();
  }, [address, chainId, connector?.type, status]);
  return (
    <RainbowKitProvider
      modalSize="compact"
      theme={resolvedTheme === "dark" ? walletDarkTheme : walletLightTheme}
    >
      {children}
    </RainbowKitProvider>
  );
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => {
    const client = new QueryClient({
      ...telemetryCaches(),
      defaultOptions: {
        queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
        mutations: { retry: false },
      },
    });
    // RainbowKit mounts its account dialog even when closed. Use address-only profiles.
    client.setQueryDefaults(getEnsNameQueryKey({ chainId: mainnet.id }), { initialData: null, staleTime: "static" });
    return client;
  });
  // reconnect() loads every wallet SDK; only run it when there is a session to restore.
  return (
    <WagmiProvider config={wagmiConfig} reconnectOnMount={restoreWalletSession}>
      <QueryClientProvider client={queryClient}>
        <WalletThemeProvider>{children}</WalletThemeProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
