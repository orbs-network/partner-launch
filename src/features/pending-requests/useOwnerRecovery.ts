import { useAccount, useConfig, useSignMessage } from "wagmi";
import { getAccount } from "wagmi/actions";
import { useMountedRef } from "@/hooks/useMountedRef";
import { isRecord } from "../onboarding/terms-policy";
import { postAsWallet } from "./workspace-auth";

export function useOwnerRecovery() {
  const config = useConfig();
  const mounted = useMountedRef();
  const { address } = useAccount();
  const { signMessageAsync } = useSignMessage();
  return async (requestId: string) => {
    if (!address) throw new Error("Connect the wallet you used for this setup.");
    const assertCurrent = () => {
      if (!mounted.current || getAccount(config).address !== address) throw new Error("Reconnect the wallet used for this setup.");
    };
    const response = await postAsWallet("/api/workspace-recovery", { requestId }, address, signMessageAsync,
      assertCurrent, { readOnly: true, requiresProof: true });
    if (!response.ok) throw new Error("Couldn’t check your saved setup. Try again.");
    const data: unknown = await response.json();
    if (!isRecord(data) || typeof data.version !== "string" || !/^\d+$/.test(data.version) ||
      (data.edit !== null && !isRecord(data.edit))) throw new Error("Refresh your setup and try again.");
    assertCurrent();
    return data;
  };
}
