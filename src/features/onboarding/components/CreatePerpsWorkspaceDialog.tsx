import type { RefObject } from "react";
import { formatBuilderFeePercent } from "../builder-fee";
import type { SubmissionPhase } from "../hooks/useSetupSubmission";
import { WalletProgressDialog } from "./WalletProgressDialog";

function describePhase(phase: SubmissionPhase) {
  switch (phase.stage) {
    case "switching":
      return { heading: "Switch to Arbitrum One", description: `Register your Dex ID on Arbitrum One. Your deposit is on ${phase.depositNetwork}.`, status: "Switching network…" };
    case "signing":
      return { heading: "Sign Dex ID registration", description: `Confirm Dex ID ${phase.code} and a trading fee of ${formatBuilderFeePercent(phase.fee)}% in your wallet. Signing on Arbitrum One doesn’t move funds.`, status: "Signing…" };
    case "sending":
      return { heading: "Submitting your request", description: "Sending your request to the Orbs team for approval within 48 hours.", status: "Submitting…" };
    case "connecting":
      return { heading: "Connect your wallet", description: "Connect the wallet that funded this workspace.", status: "Connecting…" };
    case "checking":
      return { heading: "Checking workspace details", description: "", status: "Checking…", checkingLabel: "Checking workspace details" };
  }
}

export function CreatePerpsWorkspaceDialog({ phase, open, onClose, returnFocusRef }: {
  phase: SubmissionPhase | null;
  open: boolean;
  onClose: () => void;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
}) {
  const details = phase && describePhase(phase);
  return <WalletProgressDialog returnFocusRef={returnFocusRef} onClose={onClose} progress={open && details ? {
    ...details,
    title: "Create workspace",
    listLabel: "Workspace submission steps",
    rows: [{ label: "Create and submit Dex ID", state: "active", status: details.status }],
  } : null} />;
}
