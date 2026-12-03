import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { erc20Abi, getAddress, isAddress, parseUnits, type Address, type Hex } from "viem";
import { useAccount, useConfig } from "wagmi";
import { getAccount, signMessage, switchChain, writeContract } from "wagmi/actions";
import { FUNDING_AMOUNT, FUNDING_CHAIN_ID, FUNDING_TOKEN_ADDRESS, FUNDING_TOKEN_DECIMALS } from "@/config/funding";
import { postAsWallet } from "../../pending-requests/workspace-auth";
import { useMountedRef } from "@/hooks/useMountedRef";

type Payment = { state: "unpaid" | "paid" | "pending"; id?: string; token?: string; recipient?: Address; hash?: Hex; started?: boolean };
type Action = "status" | "start" | "check" | "release";

// Dormant payment flow: currently not connected to Spot onboarding. Preserve recovery and transaction safeguards if reactivated.
export function useSpotDeploymentFee(partnerId: string) {
  const config = useConfig();
  const { address } = useAccount();
  const mounted = useMountedRef();
  const scope = `${address}:${partnerId}`;
  const [last, setLast] = useState<{ scope: string; payment: Payment }>();
  const [recovery, setRecovery] = useState({ scope, hash: "" });
  const payment = last?.scope === scope ? last.payment : undefined;
  const hash = recovery.scope === scope ? recovery.hash : "";
  const setHash = (value: string) => setRecovery({ scope, hash: value });
  function assertCurrent() {
    if (!mounted.current || !address || getAccount(config).address !== address) throw new Error("Reconnect the wallet used for this payment.");
  }
  async function request(action: Action, extra: Record<string, unknown> = {}) {
    assertCurrent();
    const response = await postAsWallet("/api/spot-payment", { action, partnerId, ...extra }, address!,
      args => signMessage(config, args), assertCurrent);
    const result = await response.json().catch(() => null);
    if (!response.ok || !result || !["unpaid", "pending", "paid"].includes(result.state)) throw new Error(result?.error || "Could not check your payment. Try again.");
    assertCurrent();
    const value: Payment = result;
    setLast({ scope, payment: value });
    return value;
  }
  async function prepare() {
    let current = await request("status");
    if (current.state === "paid") return payment?.state === "paid" ? current : undefined;
    if (current.state === "pending") {
      const candidate = hash.trim() || current.hash;
      if (!candidate) throw new Error("Check your wallet activity and enter the transaction hash to recover your payment.");
      current = await request("check", { id: current.id, hash: candidate });
      if (current.state !== "paid") throw new Error("Payment is awaiting final confirmation on Arbitrum. Check again later.");
      return current;
    }
    // Always show the unpaid state before initiating a transfer on a separate explicit click.
    if (payment?.state !== "unpaid") return;
    if (getAccount(config).chainId !== FUNDING_CHAIN_ID) await switchChain(config, { chainId: FUNDING_CHAIN_ID });
    assertCurrent();
    current = await request("start");
    if (current.state === "paid") return current;
    if (!current.started || !current.recipient || !isAddress(current.recipient)) throw new Error("A payment is already in progress. Check your wallet activity.");
    let tx: Hex;
    try {
      assertCurrent();
      tx = await writeContract(config, { account: address!, chainId: FUNDING_CHAIN_ID, address: FUNDING_TOKEN_ADDRESS, abi: erc20Abi,
        functionName: "transfer", args: [getAddress(current.recipient), parseUnits(FUNDING_AMOUNT, FUNDING_TOKEN_DECIMALS)] });
    } catch (error) {
      const rejected = (cause: unknown): boolean => !!cause && typeof cause === "object" &&
        (("code" in cause && cause.code === 4001) || ("cause" in cause && rejected(cause.cause)));
      if (rejected(error)) await request("release", { id: current.id });
      throw error;
    }
    setHash(tx);
    current = await request("check", { id: current.id, hash: tx });
    if (current.state !== "paid") throw new Error("Payment sent. Check again after Arbitrum confirms it.");
    return current;
  }
  const preparation = useMutation({ mutationFn: prepare, networkMode: "always", retry: false });
  return { payment, hash, setHash, prepare: preparation.mutateAsync, assertCurrent };
}
