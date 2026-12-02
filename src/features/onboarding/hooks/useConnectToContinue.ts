import { useEffect, useRef, useState } from "react";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useAccount, useConfig } from "wagmi";
import { getAccount } from "wagmi/actions";
import { useOnboardingStore } from "../store";

/** Resume only the navigation that explicitly opened the wallet picker. */
export function useConnectToContinue(onError: (message: string) => void) {
  const config = useConfig();
  const { status, address } = useAccount();
  const { openConnectModal, connectModalOpen } = useConnectModal();
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState<{ target: number; source: number; revision: number; address: string; integrationMode: string | null | undefined } | null>(null);
  const intent = useRef<{ target: number; source: number; revision: number; integrationMode: string | null | undefined; modalSeen: boolean } | null>(null);
  useEffect(() => () => { intent.current = null; }, []);
  useEffect(() => {
    const currentIntent = intent.current;
    if (!currentIntent) return;
    const account = getAccount(config);
    if (account.isConnected && account.address) {
      intent.current = null;
      // Wagmi can complete a connection before its onConnect callback is observed.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPending(false);
      const current = useOnboardingStore.getState();
      if (current.step !== currentIntent.source || current.revision !== currentIntent.revision || current.integrationMode !== currentIntent.integrationMode) return;
      setReady({ target: currentIntent.target, source: currentIntent.source, revision: currentIntent.revision, integrationMode: currentIntent.integrationMode, address: account.address });
      return;
    }
    if (connectModalOpen) currentIntent.modalSeen = true;
    else if (currentIntent.modalSeen && status === "disconnected") {
      intent.current = null;
      setPending(false);
    }
  }, [connectModalOpen, config, status, address, pending]);

  function connect(target: number, revision: number) {
    if (intent.current) return;
    if (!openConnectModal) { onError("Wallet connection isn’t ready. Please try again."); return; }
    const current = useOnboardingStore.getState();
    intent.current = { target, source: current.step, revision, integrationMode: current.integrationMode, modalSeen: false };
    setPending(true);
    openConnectModal();
  }
  return { pending, connect, ready, clearReady: () => setReady(null) };
}
