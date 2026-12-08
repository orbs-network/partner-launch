import { useEffect, useId, useMemo, useState } from "react";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { erc20Abi, isHash, parseUnits, type Hex } from "viem";
import { useAccount, useConfig } from "wagmi";
import { getAccount, signMessage, switchChain, writeContract } from "wagmi/actions";
import { FUNDING_CHAIN_ID, FUNDING_TOKEN_ADDRESS, FUNDING_TOKEN_DECIMALS, SPOT_DEPLOYMENT_FEE_AMOUNT } from "@/config/funding";
import { postAsWallet } from "../../pending-requests/workspace-auth";
import { useMountedRef } from "@/hooks/useMountedRef";
import { useDepositProgress } from "../hooks/useDepositProgress";
import { safeStorage } from "../state/storage";
import { isSpotPaymentTimeout, isTemporarySpotPaymentError, requestSpotPayment, SpotPaymentError, type SpotPayment } from "./spot-payment-client";

export const spotDepositLoadingMessage = "Deposit in progress…";

function walletRejected(cause: unknown): boolean {
  return !!cause && typeof cause === "object" &&
    (("code" in cause && cause.code === 4001) || ("cause" in cause && walletRejected(cause.cause)));
}

export function useSpotDeploymentFee(partnerId: string, paymentId: string | undefined, enabled: boolean, onDepositStep: boolean) {
  const config = useConfig();
  const { address } = useAccount();
  const mounted = useMountedRef();
  const client = useQueryClient();
  const progressId = `spot-deposit-${useId()}`;
  const progress = useDepositProgress(() => progressId, spotDepositLoadingMessage);
  const legacyKey = `partner-portal-spot-payment:${address?.toLowerCase()}:${partnerId.toLowerCase()}`;
  const storageKey = `${legacyKey}:${paymentId}`;
  const options = useMemo(() => {
    const key = ["spot-deployment-fee", address?.toLowerCase(), partnerId, paymentId] as const;
    return queryOptions({
      queryKey: key, staleTime: 30_000, networkMode: "always",
      retry: (failures, error) => failures < 2 && isSpotPaymentTimeout(error),
      queryFn: async ({ signal }) => {
        if (!address || !paymentId) throw new Error("Reconnect your wallet and reopen the deployment fee step.");
        // A broadcast transaction can be checked directly, including after a transient error.
        const cached = client.getQueryData<SpotPayment>(key);
        const current = cached?.state === "pending" && cached.hash ? cached : await requestSpotPayment(address, partnerId, paymentId, "status", undefined, signal);
        if (current.state !== "pending") return current;
        const saved = safeStorage.getItem(storageKey) ?? (!current.tag ? safeStorage.getItem(legacyKey) : null);
        const hash = current.hash ?? (typeof saved === "string" && isHash(saved) ? saved : undefined);
        if (!hash) return current;
        if (cached?.hash !== hash) client.setQueryData(key, { ...current, hash });
        try { return await requestSpotPayment(address, partnerId, paymentId, "check", { id: current.id, hash }, signal); }
        catch (cause) {
          if (cause instanceof SpotPaymentError && ["invalid_hash", "reverted"].includes(cause.code ?? "")) {
            safeStorage.removeItem(storageKey);
            if (!current.tag) safeStorage.removeItem(legacyKey);
            client.setQueryData(key, cause.code === "reverted"
              ? { state: "unpaid", recipient: current.recipient }
              : { ...current, hash: undefined });
          }
          throw cause;
        }
      },
    });
  }, [address, client, legacyKey, partnerId, paymentId, storageKey]);
  const ready = enabled && !!address && !!paymentId && !!partnerId;
  useEffect(() => {
    if (ready && !onDepositStep) void client.prefetchQuery(options);
  }, [client, onDepositStep, options, ready]);
  const status = useQuery({
    ...options, enabled: ready && onDepositStep,
    refetchInterval: query => {
      if (query.state.error && !isTemporarySpotPaymentError(query.state.error)) return false;
      const pending = query.state.data?.state === "pending";
      const restoring = !query.state.data && !!safeStorage.getItem(storageKey);
      return pending || restoring ? 12_000 : false;
    },
    refetchOnWindowFocus: query => query.state.data?.state === "pending" ? "always" : false,
  });
  const key = options.queryKey;
  // Retain a private claim across a dropped prompt response until the wallet is actually called.
  const [unsentPrompt, setUnsentPrompt] = useState<{ id: string; promptId: string } | null>(null);
  const canPrompt = status.data?.promptAvailable === true || (!!unsentPrompt && unsentPrompt.id === status.data?.id);
  function asWallet(body: Record<string, unknown>) {
    assertCurrent();
    return postAsWallet("/api/spot-payment", body, address!, args => signMessage(config, args), assertCurrent, { requiresProof: true });
  }
  const ownerRecovery = useMutation({
    retry: false,
    mutationFn: async (originalId: string) => {
      if (!address || !paymentId) throw new Error("Reconnect your payment wallet.");
      const payment = await requestSpotPayment(address, originalId, paymentId, "owner-status", undefined, undefined, asWallet);
      assertCurrent();
      if (payment.state === "unpaid") throw new Error("No deposit was found for that Spot Partner ID.");
      client.setQueryData(["spot-deployment-fee", address.toLowerCase(), originalId, paymentId], payment);
    },
  });
  async function request(action: "reserve" | "prompt" | "release", details?: { id?: string; promptId?: string }): Promise<SpotPayment> {
    if (!address || !paymentId) throw new Error("Reconnect your wallet and reopen the deployment fee step.");
    try { return await requestSpotPayment(address, partnerId, paymentId, action, details, undefined, asWallet); }
    catch (cause) {
      if (!isTemporarySpotPaymentError(cause)) throw cause;
      // Replaying these actions is conditional on the same reservation and prompt claim.
      return requestSpotPayment(address, partnerId, paymentId, action, details, undefined, asWallet);
    }
  }
  function assertCurrent() {
    if (!mounted.current || !address || getAccount(config).address !== address) throw new Error("Reconnect the wallet used for this deposit.");
  }
  const transfer = useMutation({
    retry: false, networkMode: "always",
    mutationFn: async () => {
      assertCurrent();
      if (status.error) throw status.error;
      const quote = status.data;
      if (!quote?.recipient || (quote.state !== "unpaid" && (quote.state !== "pending" || !canPrompt || quote.hash))) return;
      const switchRequired = getAccount(config).chainId !== FUNDING_CHAIN_ID;
      progress.start({ step: switchRequired ? "switching" : "checking", approvalRequired: false });
      if (switchRequired) {
        await switchChain(config, { chainId: FUNDING_CHAIN_ID });
        assertCurrent();
        progress.setProgress({ step: "checking", approvalRequired: false });
      }
      const reservation = quote.state === "unpaid" ? await request("reserve") : quote;
      client.setQueryData(key, reservation);
      if (reservation.state !== "pending" || !reservation.id || reservation.hash) return;
      const id = reservation.id;
      const previous = unsentPrompt;
      if (!reservation.promptAvailable && previous?.id !== id) return;
      if (reservation.recipient?.toLowerCase() !== quote.recipient.toLowerCase() || !reservation.tag)
        throw new Error("The deposit details changed. Review them and try again.");
      assertCurrent();
      const claim = previous?.id === id ? previous : { id, promptId: crypto.randomUUID() };
      setUnsentPrompt(claim);
      const current = await request("prompt", claim);
      client.setQueryData(key, current);
      if (!current.started || current.state !== "pending" || current.hash) {
        setUnsentPrompt(null);
        return;
      }
      try {
        assertCurrent();
        if (current.id !== id || !current.recipient || current.recipient !== reservation.recipient || current.tag !== reservation.tag)
          throw new Error("The deposit details changed. Review them and try again.");
      } catch (error) {
        await request("release", claim);
        setUnsentPrompt(null);
        throw error;
      }
      setUnsentPrompt(null);
      let hash: Hex;
      progress.setProgress({ step: "deposit-sign", approvalRequired: false });
      try {
        hash = await writeContract(config, { account: address!, chainId: FUNDING_CHAIN_ID, address: FUNDING_TOKEN_ADDRESS,
          abi: erc20Abi, functionName: "transfer", args: [current.recipient, parseUnits(SPOT_DEPLOYMENT_FEE_AMOUNT, FUNDING_TOKEN_DECIMALS)],
          dataSuffix: current.tag });
      } catch (error) {
        if (mounted.current) progress.setProgress(null);
        if (walletRejected(error)) {
          await request("release", claim);
          throw new Error("Deposit cancelled. You can try again.");
        }
        throw error;
      }
      safeStorage.setItem(storageKey, hash);
      await client.cancelQueries({ queryKey: key, exact: true });
      client.setQueryData(key, { ...current, hash });
      if (mounted.current) progress.setProgress({ step: "deposit-confirm", approvalRequired: false });
      // Polling and the first verification share one request for the broadcast hash.
      await client.prefetchQuery({ ...options, staleTime: 0 });
    },
    onError: () => {
      if (mounted.current) progress.setProgress(null);
      return client.invalidateQueries({ queryKey: key, exact: true });
    },
    onSuccess: () => { if (mounted.current) progress.setProgress(null); },
  });
  const recovery = useMutation({
    retry: false, networkMode: "always",
    mutationFn: async (hash: Hex) => {
      assertCurrent();
      const id = status.data?.id;
      if (!address || !paymentId || !id) throw new Error("Reopen the deposit to recover its transaction.");
      const payment = await requestSpotPayment(address, partnerId, paymentId, "recover", { id, hash });
      if (payment.state !== "paid" && (payment.state !== "pending" || !payment.hash))
        throw new Error("Check the hash again after the transaction confirms.");
      await client.cancelQueries({ queryKey: key, exact: true });
      client.setQueryData(key, payment);
      if (payment.state === "paid") safeStorage.removeItem(storageKey);
      else if (payment.hash) safeStorage.setItem(storageKey, payment.hash);
    },
  });
  return { payment: status.data, statusError: status.error, checking: status.isFetching, canPrompt,
    progress, busy: transfer.isPending || recovery.isPending || ownerRecovery.isPending, recoverAttempt: ownerRecovery.mutateAsync, deposit: transfer.mutateAsync, retry: status.refetch, recover: recovery.mutateAsync };
}
