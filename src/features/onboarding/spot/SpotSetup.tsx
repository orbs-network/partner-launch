import { useInitialPaymentLoading } from "../hooks/useInitialPaymentLoading";
import { useStoryStep } from "../hooks/useStoryStep";
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, LoaderCircle } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useAccount } from "wagmi";
import { ContentSkeleton } from "@/components/ContentSkeleton";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FUNDING_CHAIN_ID, SPOT_DEPLOYMENT_FEE_AMOUNT } from "@/config/funding";
import { DepositProgressDialog } from "../components/DepositProgressDialog";
import { SPOT_DOCS_URL } from "@/config/links";
import { OnboardingLayout } from "../components/OnboardingLayout";
import { WizardProgress } from "../components/WizardProgress";
import { StartOverButton } from "../components/StartOverButton";
import { SetupActions } from "../components/completion/SetupActions";
import { SharePreviewDialog } from "../components/completion/SharePreviewDialog";
import { WizardIntro } from "../components/WizardIntro";
import { SetupLabel } from "../components/SetupLabel";
import { getStorageAvailable } from "../state/storage";
import { RevenueWalletNotice } from "../components/RevenueWalletNotice";
import { SpotFields } from "./SpotFields";
import { SpotSummary } from "./SpotSummary";
import { SpotApprovalStatus } from "./SpotApprovalStatus";
import { SpotPaymentFeedback } from "./SpotPaymentFeedback";
import { SpotWorkspaceActionCard } from "./SpotWorkspaceActionCard";
import { cn } from "@/lib/utils";
import { CreateSpotWorkspaceDialog } from "./CreateSpotWorkspaceDialog";
import { generateSpotAppId } from "./app-id";
import { type SpotDraftScope } from "./spot-draft-storage";
import { useSpotSetup } from "./useSpotSetup";

interface SpotSetupProps {
  onExit: () => void;
  onStartOver: () => void;
  onPendingRequests?: (id: string, product: "perps" | "spot") => void;
  renderHeaderActions?: (busy: boolean) => ReactNode;
  notice?: ReactNode;
  externalBusy?: boolean;
}

export function SpotSetup(props: SpotSetupProps) {
  const { address, status: walletStatus } = useAccount();
  const connectedAddress = walletStatus === "connected" ? address : undefined;
  const wallet = connectedAddress?.toLowerCase();
  const [scope, setScope] = useState(() => ({ wallet, fresh: false }));
  if ((wallet || walletStatus === "disconnected") && wallet !== scope.wallet) setScope({ wallet, fresh: !!scope.wallet });

  return <SpotSetupForm key={scope.wallet} {...props} scope={scope} connectedAddress={connectedAddress} walletStatus={walletStatus} />;
}

function SpotSetupForm({ onExit, onStartOver, onPendingRequests, renderHeaderActions, notice, externalBusy = false,
  scope, connectedAddress, walletStatus }: SpotSetupProps & {
    scope: SpotDraftScope;
    connectedAddress?: string;
    walletStatus: ReturnType<typeof useAccount>["status"];
  }) {
  const { draft, saved, step, index, error, headingRef, progress, update, selectIntegration, navigate, next, acceptPolicy, reset, resetSubmittedForHome, back, busy, submitting, submissionPhase, waitingForId, appIdUnavailable, retryAppId, fee, feePaid, deposit, paymentStarted } = useSpotSetup(externalBusy, connectedAddress, walletStatus === "disconnected", scope);
  useStoryStep("spot", saved ? "complete" : draft.step);
  const { openConnectModal } = useConnectModal();
  const finalStep = !saved && draft.step === "deposit";
  const needsWallet = (draft.step === "wallet" || finalStep) && !connectedAddress;
  const walletConnecting = walletStatus === "connecting" || walletStatus === "reconnecting";
  const [resetOpen, setResetOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const createRef = useRef<HTMLButtonElement>(null);
  const resetRef = useRef<HTMLButtonElement>(null);
  const storageAvailable = getStorageAvailable();
  const loadingDeposit = useInitialPaymentLoading(finalStep && (
    walletConnecting || (waitingForId && !appIdUnavailable) || (!needsWallet && fee.checking && !fee.payment && !fee.statusError)
  ));
  const loadingPrompt = !saved && draft.step === "build" && waitingForId && !appIdUnavailable;
  const loadingStep = loadingDeposit || loadingPrompt;
  const showLaunchHeading = !saved && draft.step === "build" && draft.integrationMode === "ui";
  const heading = saved ? "Setup submitted" : step.title;
  function advance() {
    if (finalStep && (submissionPhase || feePaid)) setCreateOpen(true);
    if (submissionPhase || nextDisabled) return;
    if (needsWallet) openConnectModal?.();
    else void next();
  }
  const nextDisabled = busy || waitingForId || (finalStep && !feePaid) ||
    (draft.step === "integration" && !draft.integrationMode) || (needsWallet && (!openConnectModal || walletConnecting));
  return (
    <OnboardingLayout headerActions={renderHeaderActions?.(busy)} notice={notice} hideDisconnectedWallet homeDisabled={busy} onHome={saved ? resetSubmittedForHome : undefined}>
      <main id="main" className="mx-auto mt-[38px] mb-8 w-[min(640px,calc(100%-40px))] flex-1 max-[767px]:mt-3 max-[767px]:mb-0 max-[767px]:flex max-[767px]:flex-col max-[720px]:w-[calc(100%-24px)] max-[370px]:w-[calc(100%-20px)]">
        {!storageAvailable && !saved ? <p role="alert" className="mb-5 shrink-0 text-sm text-(--warning-text)">We can’t save progress in this browser. Keep this tab open until you’re done.</p> : null}
        {loadingStep && <ContentSkeleton label={loadingPrompt ? "Checking Spot Dex ID" : "Checking payment status"} className="max-[767px]:flex-1" />}
        <Card className={cn("block overflow-hidden rounded-[32px] border border-(--panel-border) bg-(--surface) p-0 shadow-[0_12px_46px_var(--card-shadow)] max-[767px]:min-h-fit max-[767px]:flex-1 max-[720px]:rounded-3xl", loadingStep && "hidden")} aria-label="Spot setup">
          {!saved ? <WizardProgress steps={progress} step={index} onNavigate={navigate} /> : null}
          {(finalStep || showLaunchHeading) && <WizardIntro id={finalStep ? "funding" : "build-ui"} product="spot" title={heading} intro={step.intro} headingRef={headingRef} />}
          <div className={`px-8 max-[720px]:px-[21px] max-[370px]:px-[17px] ${finalStep ? "pt-[27px] pb-6 max-[720px]:pt-[23px] max-[720px]:pb-[18px]" : saved ? "py-5" : "pb-8 pt-3 max-[720px]:pt-2.5"}`}>
            {!finalStep && !showLaunchHeading && <>
              <SetupLabel product="spot" />
              <h1 ref={headingRef} tabIndex={-1} className="text-[31px] leading-[1.25] font-semibold tracking-[-1px] focus:outline-none max-[720px]:text-[28px]">{heading}</h1>
            </>}
            {saved ? <div className="mt-3"><SpotApprovalStatus deliveryPending={saved.deliveryPending} /></div> : !finalStep && step.intro && <p className="mt-3 text-[15px] leading-[1.7] text-(--muted) max-[720px]:text-sm">{draft.step === "wallet" ? <RevenueWalletNotice /> : step.intro}</p>}
            {!saved && (draft.integrationMode !== "existing" && draft.step === "review") ? <a href={SPOT_DOCS_URL} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-sm text-[13px] text-(--link) hover:text-(--link-hover) hover:underline hover:underline-offset-4">Spot integration docs<ArrowUpRight size={14} aria-hidden="true" /></a> : null}
            {saved ? (
              <div>
                <section className="mt-5 border-t border-(--edge) pt-4" aria-labelledby="spot-completion-details">
                  <h2 id="spot-completion-details" className="text-sm font-medium">Setup details</h2>
                  <div className="mt-3"><SpotSummary {...saved} dexId={saved.partnerId} /></div>
                  <p className="mt-3 text-xs leading-[1.7] text-(--muted)">{connectedAddress ? "Follow its status in My setups." : "Connect your owner wallet to see it in My setups."}</p>
                </section>
                <SetupActions onOpenSetups={onPendingRequests ? () => onPendingRequests(saved.partnerId ?? generateSpotAppId(saved.appName), "spot") : undefined} busy={busy}>
                  <SharePreviewDialog product="spot" displayName={saved.appName} partnerId={saved.partnerId} busy={busy} />
                </SetupActions>
              </div>
            ) : (
              <form className={finalStep ? undefined : draft.step === "build" ? "mt-4" : "mt-6"} noValidate aria-busy={submitting || walletConnecting || fee.busy} onSubmit={(event) => { event.preventDefault(); advance(); }}>
                <fieldset disabled={busy} className="m-0 min-w-0 border-0 p-0">
                  {draft.step === "build" && draft.paymentPartnerId && <p role="status" className="mb-3 text-sm text-(--secondary-text)">
                    Your fee payment was recovered. Use the updated integration prompt.
                  </p>}
                  {(!waitingForId || draft.step === "review") && <SpotFields paymentStarted={paymentStarted} draft={draft} error={error} update={update} selectIntegration={selectIntegration} acceptPolicy={acceptPolicy} disabled={busy} />}
                  {waitingForId && !loadingStep && (appIdUnavailable ? (
                    <div role="alert"><p className="text-sm text-(--secondary-text)">We couldn’t check your Spot Dex ID.</p>
                      <Button type="button" variant="secondary" className="mt-3" onClick={retryAppId}>Try again</Button>
                    </div>
                  ) : (
                    <div role="status" aria-label="Checking Spot Dex ID" aria-busy="true"><Skeleton className="h-20 w-full rounded-xl" /></div>
                  ))}
                  {draft.step === "deposit" && !waitingForId ? <SpotPaymentFeedback key={draft.paymentId + String(connectedAddress)} fee={fee} onDeposit={deposit} needsWallet={needsWallet} connect={walletConnecting ? undefined : openConnectModal} /> : null}
                </fieldset>
                {finalStep && !waitingForId && <div aria-disabled={!feePaid && !submissionPhase} className="mt-4">
                  <SpotWorkspaceActionCard title="2. Submit setup">
                    <p id="spot-create-description" className="text-sm leading-relaxed text-(--muted)">Sign in your wallet to submit your Spot setup for review.</p>
                    <Button ref={createRef} type="submit" className="w-full rounded-xl whitespace-normal" aria-haspopup="dialog"
                      aria-describedby={feePaid ? "spot-create-description" : "spot-create-locked"} disabled={!submissionPhase && nextDisabled}>
                      {submissionPhase ? "View submission progress" : "Submit setup"}
                      {submitting && <LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                    </Button>
                    {!feePaid && <p id="spot-create-locked" className="text-center text-sm text-(--secondary-text)">Available after payment</p>}
                  </SpotWorkspaceActionCard>
                </div>}
                <div className={cn("mt-7 flex gap-3", draft.step === "build" && "mt-4", finalStep && "mt-3")}>
                  <Button type="button" disabled={busy} variant="ghost" className={finalStep ? "min-w-[85px] text-[13px] max-[720px]:min-w-[77px] max-[720px]:text-[12px]" : "shrink-0 px-3 text-[13px]"} onClick={() => { if (!back()) onExit(); }}><ArrowLeft size={18} aria-hidden="true" />Back</Button>
                  {!finalStep && <Button type="submit" disabled={nextDisabled} className="min-w-0 flex-1 whitespace-normal px-3 text-[13px]">
                    {needsWallet ? "Connect wallet" : "Next"}<ArrowRight size={18} aria-hidden="true" />
                  </Button>}
                </div>
                <p role="status" className="sr-only">{submissionPhase === "signing" ? "Confirm the signature in the wallet that paid the fee." : submitting ? "Submitting your Spot setup." : fee.busy ? "Follow the payment prompt in your wallet." : ""}</p>
              </form>
            )}
          </div>
        </Card>
        {!saved && !loadingStep ? <div className="mt-3 flex shrink-0 items-center justify-between gap-2 px-2 max-[370px]:px-0 text-[13px] text-(--muted)" data-setup-footer="">
          <span className="flex items-center gap-1.5 leading-normal max-[370px]:max-w-[180px]"><Check size={14} className="shrink-0 text-(--icon-accent) max-[370px]:hidden" aria-hidden="true" />{storageAvailable ? <><span className="max-[720px]:hidden">Your progress is saved automatically</span><span className="min-[721px]:hidden">Progress saved</span></> : "Progress kept in this tab"}</span>
          <StartOverButton ref={resetRef} disabled={busy} onClick={() => setResetOpen(true)} />
        </div> : null}
      </main>
      <CreateSpotWorkspaceDialog phase={createOpen ? submissionPhase : null} onClose={() => setCreateOpen(false)} returnFocusRef={saved ? headingRef : createRef} />
      {draft.step === "deposit" && !saved && <DepositProgressDialog feePayment progress={fee.progress.progress} open={fee.progress.open}
        onClose={fee.progress.close} returnFocusRef={headingRef} chainId={FUNDING_CHAIN_ID} transferDescription={`Confirm the ${SPOT_DEPLOYMENT_FEE_AMOUNT} USDC deployment fee`} />}
      {!saved && <ConfirmDialog intent="reset" description="Clear your unfinished Spot details and return to the setup choices?" returnFocusRef={resetRef} open={resetOpen} onClose={() => setResetOpen(false)} onConfirm={() => { if (!busy && reset()) { setResetOpen(false); onStartOver(); } }} />}
    </OnboardingLayout>
  );
}
