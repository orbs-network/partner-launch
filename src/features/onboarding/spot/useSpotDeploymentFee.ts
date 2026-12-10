import { trackOperation, type StoryFields } from "@/lib/telemetry/analytics";
import { trackDepositStatus } from "@/lib/telemetry/deposit-status";
import { useId, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BaseError, erc20Abi, formatUnits, isHash, ExecutionRevertedError, InsufficientFundsError, TransactionRejectedRpcError, UserRejectedRequestError, type Address, type Hash } from "viem";
import { useAccount, useConfig } from "wagmi";
import { getAccount, getPublicClient, switchChain, writeContract } from "wagmi/actions";
import { FUNDING_CHAIN_ID, FUNDING_TOKEN_ADDRESS, FUNDING_TOKEN_DECIMALS, SPOT_DEPLOYMENT_FEE_AMOUNT } from "@/config/funding";
import { useMountedRef } from "@/hooks/useMountedRef";
import { mockMode } from "../mock/mode";
import { signMockAction } from "../mock/sign-action";
import { useDepositProgress } from "../hooks/useDepositProgress";
import { safeStorage, getStorageAvailable } from "../state/storage";
import { originalSpotCandidate } from "./app-id";
import { directSpotFeeTag, legacySpotFeeTag } from "./direct-spot-fee";
import { readWalletSpotPayments, type SpotPayment, type WalletSpotPayments } from "./spot-payment-client";
import { readSpotTransfer, savedTransferQuote, transferStorageKey, type SpotTransferTarget } from "./spot-transfer-receipt";
import { checkSpotTransferBalance, spotTransferAmount, transferExceedsBalance } from "./spot-transfer-balance";

export const spotDepositLoadingMessage = "Payment in progress…";

function transferTarget(wallet: WalletSpotPayments, address: Address, base: string, paymentId: string, partnerId: string, recovered: boolean): SpotTransferTarget {
  const row = wallet.payments.find(p => originalSpotCandidate(base, p.requested) && (!p.requestId || p.requestId === paymentId ||
    p.tag === legacySpotFeeTag(address.toLowerCase(), p.requested, paymentId) || (recovered && p.assigned === partnerId.toLowerCase())));
  const id = row?.requestId ?? paymentId;
  const tag = row ? row.tag : directSpotFeeTag(address, base);
  const quote = (!row && tag ? savedTransferQuote(address, tag) : undefined) ?? wallet.quote;
  return { cursor: {}, id, quote: row ? undefined : quote, recipient: row?.recipient ?? quote.recipient,
    amount: BigInt(row?.amount ?? quote.amount), tag,
    hash: row?.hash ?? undefined, verified: row?.verified ?? false, assignedPartnerId: originalSpotCandidate(base, row?.assigned), firstBlock: row ? BigInt(row.firstBlock) : undefined,
    previousPrompt: row?.previousPrompt ?? false, usedHashes: new Set(wallet.payments.flatMap(p => p.requestId && p.requestId !== id && p.hash ? [p.hash] : [])) };
}

export function useSpotDeploymentFee(base: string, partnerId: string, paymentId: string | undefined, active: boolean, onDepositStep: boolean, recovered: boolean) {
  const config = useConfig();
  const { address, isConnected } = useAccount();
  const mounted = useMountedRef();
  const client = useQueryClient();
  const progressId = `spot-deposit-${useId()}-${address}-${paymentId}`;
  function paymentToastId(hash?: Hash) { return hash ? `${progressId}-${hash.toLowerCase()}` : progressId; }
  const progress = useDepositProgress(() => progressId, spotDepositLoadingMessage);
  const wallet = useQuery({ queryKey: ["spot-wallet-payments", address?.toLowerCase()], queryFn: () => readWalletSpotPayments(address!),
    enabled: active && isConnected && !!address && !mockMode, staleTime: Infinity, gcTime: Infinity, retry: false, retryOnMount: false,
    refetchOnWindowFocus: false, refetchOnReconnect: false, refetchOnMount: false });
  const target = useMemo(() => wallet.data && address && base && paymentId
    ? transferTarget(wallet.data, address, base, paymentId, partnerId, recovered) : undefined,
  [wallet.data, address, base, paymentId, partnerId, recovered]);
  const key = ["spot-deployment-fee", address?.toLowerCase(), base, paymentId] as const;
  const rpc = getPublicClient(config, { chainId: FUNDING_CHAIN_ID });
  async function readPayment(target?: SpotTransferTarget) {
    if (mockMode) return client.getQueryData<SpotPayment>(key) ?? { state: "unpaid" } satisfies SpotPayment;
    if (!rpc || !target || !address) throw new Error("Connect your wallet to check your payment.");
    const legacyKey = `partner-portal-spot-payment:${address.toLowerCase()}:${partnerId.toLowerCase()}`;
    const storedLegacy = safeStorage.getItem(legacyKey + ":" + paymentId) ?? (!target.tag ? safeStorage.getItem(legacyKey) : null);
    // Support can recover an older transfer from the wallet's transaction history on a fresh device.
    const recoveryHash = new URLSearchParams(window.location.hash.slice(1)).get("spot-payment");
    if (recoveryHash !== null && (!isHash(recoveryHash) || target.usedHashes.has(recoveryHash.toLowerCase())))
      throw new Error("Check the original Spot transaction hash and the setup it belongs to.");
    const payment = await readSpotTransfer(rpc, address, target, storedLegacy ?? recoveryHash);
    trackDepositStatus({ product: "spot", chainId: FUNDING_CHAIN_ID, walletAddress: address, partnerId,
      amountUsdc: formatUnits(target.amount, FUNDING_TOKEN_DECIMALS), transactionHash: payment.revertedHash ?? payment.hash,
      paymentState: payment.revertedHash ? "invalid" : payment.state === "paid" ? "confirmed" : payment.state,
    });
    return payment;
  }
  const status = useQuery({ queryKey: key, enabled: active && !!paymentId && !!address && onDepositStep && (mockMode || !!target),
    queryFn: () => readPayment(target),
    networkMode: "always", retry: false, staleTime: 30_000, refetchOnWindowFocus: false,
    refetchInterval: q => q.state.data?.state === "pending" ? 2500 : false,
  });
  function assertCurrent() {
    if (!mounted.current || !address || getAccount(config).address !== address) throw new Error("Reconnect the wallet used for this payment.");
  }
  const transfer = useMutation({
    retry: false, networkMode: "always",
    mutationFn: async (setup: StoryFields) => {
      assertCurrent();
      if (!address || !base || !paymentId) return;
      if (mockMode) {
        if (status.data?.state !== "unpaid") return;
        progress.start({ step: "deposit-sign", approvalRequired: false });
        await signMockAction(config, address, "spot", "Submit fee", partnerId, FUNDING_CHAIN_ID);
        assertCurrent();
        client.setQueryData<SpotPayment>(key, { state: "paid" });
        return;
      }
      const walletData = wallet.data && !wallet.error ? wallet.data : (await wallet.refetch({ throwOnError: true })).data;
      assertCurrent();
      if (!walletData) throw new Error("Couldn’t load the deployment fee. Try again.");
      const paymentTarget = target && walletData === wallet.data ? target : transferTarget(walletData, address, base, paymentId, partnerId, recovered);
      const payment = paymentTarget === target && status.data && !status.error ? status.data : await client.fetchQuery({
        queryKey: key, queryFn: () => readPayment(paymentTarget), staleTime: 0, retry: false,
      });
      assertCurrent();
      if (payment.state !== "unpaid") return;
      return trackOperation("spot-fee-transfer", "deposit", { ...setup, product: "spot", chainId: FUNDING_CHAIN_ID,
        walletAddress: address, partnerId, amountUsdc: SPOT_DEPLOYMENT_FEE_AMOUNT }, async op => {
        if (!rpc || !paymentTarget.tag || paymentTarget.amount !== spotTransferAmount || paymentTarget.recipient.toLowerCase() === address.toLowerCase())
          throw new Error("Check the details of your earlier payment before paying again.");
        if (paymentTarget.quote && (paymentTarget.quote.authorization !== walletData.quote.authorization || paymentTarget.recipient.toLowerCase() !== walletData.quote.recipient.toLowerCase()))
          throw new Error("Your payment details changed. Check your earlier transaction before paying again.");
        const storageKey = transferStorageKey(address, paymentTarget);
        if (!navigator.locks) throw new Error("Use a browser that supports safe payment across tabs.");
        return navigator.locks.request(storageKey, { ifAvailable: true }, async lock => {
          const recorded = safeStorage.getItem(storageKey);
          if (!lock || (recorded && !paymentTarget.usedHashes.has(recorded))) throw new Error("A payment is already in progress. Check your wallet activity.");
          const switching = getAccount(config).chainId !== FUNDING_CHAIN_ID;
          progress.start({ step: switching ? "switching" : "checking", approvalRequired: false });
          if (switching) {
            op.progress("network-switch");
            await switchChain(config, { chainId: FUNDING_CHAIN_ID });
          }
          op.progress("preflight");
          assertCurrent();
          const [, firstBlock] = await Promise.all([checkSpotTransferBalance(config, address), rpc.getBlockNumber({ cacheTime: 0 })]);
          assertCurrent();
          if (getAccount(config).chainId !== FUNDING_CHAIN_ID) throw new Error("Switch to Arbitrum before paying the fee.");
          if (paymentTarget.quote) safeStorage.setItem(storageKey + ":quote", JSON.stringify(paymentTarget.quote));
          safeStorage.setItem(storageKey + ":block", String(firstBlock));
          safeStorage.setItem(storageKey, "prompt");
          if (!getStorageAvailable()) {
            safeStorage.removeItem(storageKey);
            throw new Error("Enable browser storage so your payment can be recovered, then try again.");
          }
          progress.setProgress({ step: "deposit-sign", approvalRequired: false });
          op.progress("deposit-sign");
          let hash: Hash;
          try {
            hash = await writeContract(config, { account: address, chainId: FUNDING_CHAIN_ID, address: FUNDING_TOKEN_ADDRESS,
              abi: erc20Abi, functionName: "transfer", args: [paymentTarget.recipient, spotTransferAmount], dataSuffix: paymentTarget.tag! });
          } catch (error) {
            if (error instanceof BaseError && error.walk(e => e instanceof UserRejectedRequestError || (typeof e === "object" && e !== null && "code" in e && e.code === 4001))) {
              safeStorage.removeItem(storageKey);
              throw new Error("Payment cancelled. You can try again.");
            }
            if (transferExceedsBalance(error) || (error instanceof BaseError && error.walk(e => e instanceof ExecutionRevertedError ||
                e instanceof InsufficientFundsError || e instanceof TransactionRejectedRpcError))) safeStorage.removeItem(storageKey);
            throw error;
          }
          safeStorage.setItem(storageKey, hash);
          op.progress("broadcast", { transactionHash: hash, paymentState: "pending" });
          if (mounted.current && getAccount(config).address === address)
            progress.setProgress({ step: "deposit-confirm", approvalRequired: false }, paymentToastId(hash));
          await client.cancelQueries({ queryKey: key, exact: true });
          client.setQueryData<SpotPayment>(key, { state: "pending", hash });
          return hash;
        });
      }, hash => ({ transactionHash: hash, paymentState: "pending" }));
    },
    onSettled: () => {
      if (mounted.current) progress.setProgress(null);
      if (!mockMode) void client.invalidateQueries({ queryKey: key, exact: true });
    },
  });
  const statusError = wallet.error ?? status.error;
  return { payment: status.data, statusError, checking: wallet.isFetching || status.isFetching, progress, paymentToastId,
    busy: transfer.isPending, deposit: transfer.mutateAsync };
}
