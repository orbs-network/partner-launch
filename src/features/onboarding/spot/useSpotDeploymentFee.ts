import { settleSpotFee, trackSpotFeeTransfer, type StoryFields } from "@/lib/telemetry/analytics";
import { useId, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BaseError, erc20Abi, formatUnits, UserRejectedRequestError, type Hash } from "viem";
import { useAccount, useConfig } from "wagmi";
import { getAccount, getPublicClient, switchChain, writeContract } from "wagmi/actions";
import { FUNDING_CHAIN_ID, FUNDING_TOKEN_ADDRESS, FUNDING_TOKEN_DECIMALS, SPOT_DEPLOYMENT_FEE_AMOUNT } from "@/config/funding";
import { useMountedRef } from "@/hooks/useMountedRef";
import { mockMode } from "../mock/mode";
import { signMockAction } from "../mock/sign-action";
import { useDepositProgress } from "../hooks/useDepositProgress";
import { storedSpotPayment, transferTarget } from "./spot-stored-payment";
import { readWalletSpotPayments, recordSpotPayment, type SpotPayment, type WalletSpotPayments } from "./spot-payment-client";
import { checkSpotTransferBalance, spotTransferAmount } from "./spot-transfer-balance";

export const spotDepositLoadingMessage = "Payment in progress…";

export function useSpotDeploymentFee(base: string, partnerId: string, paymentId: string | undefined, active: boolean, recovered: boolean) {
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
  function availableCredit(data?: WalletSpotPayments) {
    return paymentId && data?.credit && (!data.credit.requestId || data.credit.requestId === paymentId) ? data.credit.id : undefined;
  }
  const credit = availableCredit(wallet.data);
  const key = ["spot-deployment-fee", address?.toLowerCase(), base, paymentId] as const;
  const rpc = getPublicClient(config, { chainId: FUNDING_CHAIN_ID });
  const stored = target ? storedSpotPayment(target) : undefined;
  const status = useQuery<SpotPayment>({ queryKey: key, enabled: false, staleTime: Infinity });
  function assertCurrent() {
    if (!mounted.current || !address || getAccount(config).address !== address) throw new Error("Reconnect the wallet used for this payment.");
  }
  const transfer = useMutation({
    retry: false, networkMode: "always",
    mutationFn: async (setup: StoryFields) => {
      assertCurrent();
      if (!address || !base || !paymentId) return;
      if (mockMode) {
        if (status.data?.state === "paid") return;
        progress.start({ step: "deposit-sign", approvalRequired: false });
        await signMockAction(config, address, "spot", "Submit fee", partnerId, FUNDING_CHAIN_ID);
        assertCurrent();
        client.setQueryData<SpotPayment>(key, { state: "paid" });
        return;
      }
      progress.start({ step: "checking", approvalRequired: false });
      const walletData = wallet.data ?? (await wallet.refetch({ throwOnError: true })).data;
      assertCurrent();
      if (availableCredit(walletData)) return;
      if (!walletData) throw new Error("Couldn’t load the deployment fee. Try again.");
      const paymentTarget = target && walletData === wallet.data ? target : transferTarget(walletData, address, base, paymentId, partnerId, recovered);
      if (paymentTarget.verified && paymentTarget.hash) return;
      if (!navigator.locks) throw new Error("Use a browser that supports safe payment across tabs.");
      return navigator.locks.request(`spot-payment:${address.toLowerCase()}:${base.toLowerCase()}`, { ifAvailable: true }, async lock => {
        if (!lock) throw new Error("A payment is already in progress in another tab.");
        if (!rpc) throw new Error("The payment network is unavailable.");
        const hash = await trackSpotFeeTransfer({ ...setup, product: "spot", chainId: FUNDING_CHAIN_ID,
          walletAddress: address, partnerId, amountUsdc: SPOT_DEPLOYMENT_FEE_AMOUNT }, async op => {
          if (!paymentTarget.tag || paymentTarget.amount !== spotTransferAmount || paymentTarget.recipient.toLowerCase() === address.toLowerCase())
            throw new Error("Check the details of your earlier payment before paying again.");
          if (paymentTarget.recipient.toLowerCase() !== walletData.quote.recipient.toLowerCase() ||
            (paymentTarget.quote && paymentTarget.quote.authorization !== walletData.quote.authorization))
            throw new Error("Your payment details changed. Check your earlier transaction before paying again.");
          const switching = getAccount(config).chainId !== FUNDING_CHAIN_ID;
          if (switching) {
            progress.setProgress({ step: "switching", approvalRequired: false });
            op.progress("network-switch");
            await switchChain(config, { chainId: FUNDING_CHAIN_ID });
            progress.setProgress({ step: "checking", approvalRequired: false });
          }
          op.progress("preflight");
          assertCurrent();
          await checkSpotTransferBalance(config, address);
          assertCurrent();
          if (getAccount(config).chainId !== FUNDING_CHAIN_ID) throw new Error("Switch to Arbitrum before paying the fee.");
          progress.setProgress({ step: "deposit-sign", approvalRequired: false });
          op.progress("deposit-sign");
          let hash: Hash;
          try {
            hash = await writeContract(config, { account: address, chainId: FUNDING_CHAIN_ID, address: FUNDING_TOKEN_ADDRESS,
              abi: erc20Abi, functionName: "transfer", args: [paymentTarget.recipient, spotTransferAmount], dataSuffix: paymentTarget.tag! });
          } catch (error) {
            if (error instanceof BaseError && error.walk(e => e instanceof UserRejectedRequestError || (typeof e === "object" && e !== null && "code" in e && e.code === 4001))) {
              throw new Error("Payment cancelled. You can try again.");
            }
            throw error;
          }
          return hash;
        });
        const details = { id: paymentTarget.id, tag: paymentTarget.tag, quote: paymentTarget.quote,
          assignedPartnerId: paymentTarget.assignedPartnerId, hash };
        client.setQueryData<SpotPayment>(key, { ...details, state: "pending" });
        if (mounted.current && getAccount(config).address === address)
          progress.setProgress({ step: "deposit-confirm", approvalRequired: false }, paymentToastId(hash));
        // Only confirm the hash returned by this wallet prompt.
        const receipt = await rpc.waitForTransactionReceipt({ hash, timeout: 120_000 });
        if (receipt.status !== "success") {
          settleSpotFee(hash, "invalid");
          throw new Error("The transfer failed. You can try paying again.");
        }
        const confirmedHash = receipt.transactionHash;
        for (let attempt = 0; attempt < 12; attempt++) {
          if (await recordSpotPayment(address, base, confirmedHash, details.tag, details.quote)) {
            client.setQueryData<SpotPayment>(key, { ...details, hash: confirmedHash, state: "paid" });
            settleSpotFee(hash, "confirmed");
            return;
          }
          if (attempt < 11) await new Promise(resolve => setTimeout(resolve, 2500));
        }
        throw new Error("Your transaction is still pending. Check your wallet activity.");
      });
    },
    onError: () => {
      client.setQueryData<SpotPayment>(key, previous => previous?.state === "pending" ? { state: "unpaid" } : previous);
    },
    onSettled: () => { if (mounted.current) progress.setProgress(null); },
  });
  const statusError = wallet.error;
  const current = stored?.state === "paid" ? stored : status.data ?? stored ?? (mockMode ? { state: "unpaid" as const } : undefined);
  const payment: SpotPayment | undefined = credit && paymentId && (!current || current.state === "unpaid")
    ? { state: "paid", manualCreditId: credit, id: paymentId } : current;
  const amountUsdc = target && payment?.state !== "unpaid" && !payment?.manualCreditId
    ? formatUnits(target.amount, FUNDING_TOKEN_DECIMALS) : SPOT_DEPLOYMENT_FEE_AMOUNT;
  return { payment, amountUsdc, statusError: payment?.manualCreditId ? wallet.error : statusError, loadingWalletPayments: wallet.isLoading,
    checking: wallet.isFetching, progress, paymentToastId,
    busy: transfer.isPending, deposit: transfer.mutateAsync };
}
