import { useEffect, useRef, useState } from "react";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useAccount, useConfig } from "wagmi";
import { getAccount, watchAccount } from "wagmi/actions";
import { useOnboardingStore } from "../store";

/** Resume only the navigation that explicitly opened the wallet picker. */
export function useConnectToContinue(onError: (message: string) => void) {
  const config = useConfig();
  const { status } = useAccount();
  const { openConnectModal, connectModalOpen } = useConnectModal();
  const [pending, setPending] = useState(false);
  const intent = useRef<{ modalSeen: boolean; unsubscribe: () => void } | null>(null);
  useEffect(() => () => {
    intent.current?.unsubscribe();
    intent.current = null;
  }, []);
  useEffect(() => {
    const current = intent.current;
    if (!current) return;
    if (connectModalOpen) current.modalSeen = true;
    else if (current.modalSeen && status === "disconnected") {
      current.unsubscribe();
      intent.current = null;
      setPending(false);
    }
  }, [connectModalOpen, status]);

  function connect(onConnected: () => void) {
    if (intent.current) return;
    if (!openConnectModal) { onError("Wallet connection isn’t ready. Please try again."); return; }
    const source = useOnboardingStore.getState();
    if (getAccount(config).isConnected) { onConnected(); return; }
    // Subscribe before opening the picker so an immediate connection is observed.
    const unsubscribe = watchAccount(config, { onChange(wallet) {
      if (!wallet.isConnected || !wallet.address || intent.current?.unsubscribe !== unsubscribe) return;
      unsubscribe();
      intent.current = null;
      setPending(false);
      const current = useOnboardingStore.getState();
      if (current.step === source.step && current.revision === source.revision && current.integrationMode === source.integrationMode) onConnected();
    } });
    intent.current = { modalSeen: false, unsubscribe };
    setPending(true);
    openConnectModal();
  }
  return { pending, connect };
}
