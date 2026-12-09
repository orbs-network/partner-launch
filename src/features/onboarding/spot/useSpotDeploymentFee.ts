import { spotPromptClaim } from "./spot-prompt-claim";
import { useEffect, useId, useMemo, useRef } from "react";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BaseError, erc20Abi, ExecutionRevertedError, InsufficientFundsError, isHash, TransactionRejectedRpcError, type Hex } from "viem";
import { useAccount, useConfig } from "wagmi";
import { getAccount, switchChain, writeContract } from "wagmi/actions";
import { FUNDING_CHAIN_ID, FUNDING_TOKEN_ADDRESS } from "@/config/funding";
import { checkSpotTransferBalance, spotTransferAmount, transferExceedsBalance } from "./spot-transfer-balance";
import { useMountedRef } from "@/hooks/useMountedRef";
import { useDepositProgress } from "../hooks/useDepositProgress";
import { safeStorage } from "../state/storage";
import { isSpotPaymentTimeout, isTemporarySpotPaymentError, requestSpotPayment, SpotPaymentError, type SpotPayment } from "./spot-payment-client";

export const spotDepositLoadingMessage = "Payment in progress…";

type Broadcast = { hash: Hex; sentAt: number };
function isFreshBroadcast(hash: Hex | undefined, broadcast: Broadcast | undefined) {
  return !!broadcast && broadcast.hash === hash && Date.now() - broadcast.sentAt < 12_000;
}

function walletRejected(cause: unknown): boolean {
  return !!cause && typeof cause === "object" &&
    (("code" in cause && cause.code === 4001) || ("cause" in cause && walletRejected(cause.cause)));
}

export function useSpotDeploymentFee(partnerId: string, paymentId: string | undefined, enabled: boolean, onDepositStep: boolean, receiptToken?: string) {
  const config = useConfig();
  const { address } = useAccount();
  const mounted = useMountedRef();
  const client = useQueryClient();
  const progressId = `spot-deposit-${useId()}-${address}-${paymentId}`;
  function paymentToastId(hash?: Hex) { return hash ? `${progressId}-${hash.toLowerCase()}` : progressId; }
  const progress = useDepositProgress(() => progressId, spotDepositLoadingMessage);
  const broadcast = useRef<Broadcast | undefined>(undefined);
  const legacyKey = `partner-portal-spot-payment:${address?.toLowerCase()}:${partnerId.toLowerCase()}`;
  const storageKey = `${legacyKey}:${paymentId}`;
  const promptKey = storageKey + ":unsent";
  const options = useMemo(() => {
    const key = ["spot-deployment-fee", address?.toLowerCase(), partnerId, paymentId] as const;
    let search: { id?: string; cursor?: string } = {};
    return queryOptions({
      queryKey: key, staleTime: 30_000, networkMode: "always",
      retry: (failures, error) => failures < 2 && isSpotPaymentTimeout(error),
      queryFn: async ({ signal }) => {
        if (!address || !paymentId) throw new Error("Connect your payment wallet and try again.");
        const locate = async (payment: SpotPayment) => {
          if (payment.state !== "pending" || payment.promptAvailable || !payment.tag || !payment.id) return payment;
          if (!payment.hash && await spotPromptClaim(promptKey + payment.id, "read")) return { ...payment, promptAvailable: true };
          const cursor = search.id === payment.id ? search.cursor : undefined;
          const found = await requestSpotPayment(address, partnerId, paymentId, "locate", { id: payment.id, cursor }, signal);
          search = { id: payment.id, cursor: found.nextCursor };
          return found;
        };
        // A broadcast transaction can be checked directly, including after a transient error.
        const cached = client.getQueryData<SpotPayment>(key);
        const current = cached?.state === "pending" && cached.hash ? cached : await requestSpotPayment(address, partnerId, paymentId, "status", { receiptToken }, signal);
        if (current.state !== "pending") {
          if (current.state === "unpaid") safeStorage.removeItem(storageKey);
          return current;
        }
        const saved = safeStorage.getItem(storageKey) ?? (!current.tag ? safeStorage.getItem(legacyKey) : null);
        const hash = current.hash ?? (typeof saved === "string" && isHash(saved) ? saved : undefined);
        if (!hash) return locate(current);
        if (cached?.hash !== hash) client.setQueryData(key, { ...current, hash });
        try {
          const checked = await requestSpotPayment(address, partnerId, paymentId, "check", { id: current.id, hash }, signal);
          if (checked.state === "unpaid" || checked.id !== current.id) safeStorage.removeItem(storageKey);
          // Check a newly sent hash directly before scanning for a possible replacement.
          if (checked.state === "pending" && isFreshBroadcast(checked.hash, broadcast.current)) return checked;
          return await locate(checked);
        }
        catch (cause) {
          if (cause instanceof SpotPaymentError && ["invalid_hash", "reverted"].includes(cause.code ?? "")) {
            safeStorage.removeItem(storageKey);
            if (!current.tag) safeStorage.removeItem(legacyKey);
            if (cause.code === "reverted") return { state: "unpaid", recipient: current.recipient, revertedHash: hash } satisfies SpotPayment;
            return { ...current, hash: undefined };
          }
          throw cause;
        }
      },
    });
  }, [address, client, legacyKey, partnerId, paymentId, promptKey, receiptToken, storageKey]);
  const ready = enabled && !!address && !!paymentId && !!partnerId;
  useEffect(() => {
    if (ready && !onDepositStep) void client.prefetchQuery(options);
  }, [client, onDepositStep, options, ready]);
  const status = useQuery({
    ...options, enabled: ready && onDepositStep,
    refetchInterval: query => {
      if (query.state.error && !isTemporarySpotPaymentError(query.state.error)) return false;
      const pending = query.state.data?.state === "pending";
      if (pending && !query.state.error && isFreshBroadcast(query.state.data?.hash, broadcast.current)) return 2000;
      const restoring = !query.state.data && !!safeStorage.getItem(storageKey);
      return pending || restoring ? 12_000 : false;
    },
    refetchOnWindowFocus: query => query.state.data?.state === "pending" ? "always" : false,
  });
  const key = options.queryKey;
  const canPrompt = status.data?.promptAvailable === true;
  async function request(action: "reserve" | "prompt" | "release", details?: { id?: string; promptId?: string }): Promise<SpotPayment> {
    if (!address || !paymentId) throw new Error("Connect your payment wallet and try again.");
    if (action !== "release") assertCurrent();
    try { return await requestSpotPayment(address, partnerId, paymentId, action, details); }
    catch (cause) {
      if (!isTemporarySpotPaymentError(cause)) throw cause;
      // Replaying these actions is conditional on the same reservation and prompt claim.
      if (action !== "release") assertCurrent();
      return requestSpotPayment(address, partnerId, paymentId, action, details);
    }
  }
  function assertCurrent() {
    if (!mounted.current || !address || getAccount(config).address !== address) throw new Error("Reconnect the wallet used for this payment.");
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
      if (!reservation.promptAvailable) return;
      if (reservation.recipient?.toLowerCase() !== quote.recipient.toLowerCase() || !reservation.tag)
        throw new Error("The payment details changed. Review them and try again.");
      assertCurrent();
      await checkSpotTransferBalance(config, address!);
      assertCurrent();
      const claimKey = promptKey + id;
      const promptId = await spotPromptClaim(claimKey, "prepare");
      if (!promptId) throw new Error("Couldn’t reserve the wallet prompt.");
      const claim = { id, promptId };
      const current = await request("prompt", claim);
      client.setQueryData(key, current);
      if (!current.started || current.state !== "pending" || current.hash) {
        await spotPromptClaim(claimKey, "consume", promptId);
        return;
      }
      assertCurrent();
      if (getAccount(config).chainId !== FUNDING_CHAIN_ID || current.id !== id || !current.recipient ||
          current.recipient !== reservation.recipient || current.tag !== reservation.tag)
        throw new Error("The payment details changed. Review them and try again.");
      if (!await spotPromptClaim(claimKey, "consume", promptId)) return;
      try {
        assertCurrent();
        if (getAccount(config).chainId !== FUNDING_CHAIN_ID) throw new Error("Switch to Arbitrum before paying the fee.");
      } catch (error) {
        await request("release", claim);
        throw error;
      }
      let hash: Hex;
      progress.setProgress({ step: "deposit-sign", approvalRequired: false });
      try {
        hash = await writeContract(config, { account: address!, chainId: FUNDING_CHAIN_ID, address: FUNDING_TOKEN_ADDRESS,
          abi: erc20Abi, functionName: "transfer", args: [current.recipient, spotTransferAmount],
          dataSuffix: current.tag });
      } catch (error) {
        if (walletRejected(error)) {
          client.setQueryData(key, await request("release", claim));
          throw new Error("Payment cancelled. You can try again.");
        }
        if (transferExceedsBalance(error)) {
          client.setQueryData(key, await request("release", claim));
          throw new Error("The transfer failed because your Arbitrum USDC balance was too low. Check your balance and try paying again.");
        }
        if (error instanceof BaseError && error.walk(cause => cause instanceof ExecutionRevertedError ||
          cause instanceof InsufficientFundsError || cause instanceof TransactionRejectedRpcError)) {
          client.setQueryData(key, await request("release", claim));
        }
        throw error;
      }
      broadcast.current = { hash, sentAt: Date.now() };
      safeStorage.setItem(storageKey, hash);
      if (mounted.current && getAccount(config).address === address) {
        progress.setProgress({ step: "deposit-confirm", approvalRequired: false }, paymentToastId(hash));
      }
      await client.cancelQueries({ queryKey: key, exact: true });
      client.setQueryData(key, { ...current, hash });
      // Polling and the first verification share one request for the broadcast hash.
      void client.prefetchQuery({ ...options, staleTime: 0 });
    },
    onError: () => {
      if (mounted.current) progress.setProgress(null);
      void client.invalidateQueries({ queryKey: key, exact: true });
    },
    onSuccess: () => { if (mounted.current) progress.setProgress(null); },
  });
  const recovery = useMutation({
    retry: false,
    mutationFn: async (hash: Hex) => {
      assertCurrent();
      const id = status.data?.id;
      if (!address || !paymentId || !id || status.data?.state !== "pending") throw new Error("Check the current payment first.");
      try {
        const payment = await requestSpotPayment(address, partnerId, paymentId, "recover", { id, hash });
        assertCurrent();
        await client.cancelQueries({ queryKey: key, exact: true });
        client.setQueryData(key, payment);
      } finally { void client.invalidateQueries({ queryKey: key, exact: true }); }
    },
  });
  return { recover: recovery.mutateAsync, recovering: recovery.isPending, payment: status.data, statusError: status.error, checking: status.isFetching, canPrompt,
    progress, paymentToastId, busy: transfer.isPending || recovery.isPending, deposit: transfer.mutateAsync, retry: status.refetch };
}
