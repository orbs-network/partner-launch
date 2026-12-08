import type { RefObject } from "react";
import type { useSetupSubmission } from "../hooks/useSetupSubmission";
import { WalletProgressDialog } from "./WalletProgressDialog";

export function CreatePerpsWorkspaceDialog({ phase, open, onClose, returnFocusRef }: {
  phase: ReturnType<typeof useSetupSubmission>["phase"];
  open: boolean;
  onClose: () => void;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
}) {
  const sending = phase === "sending";
  const connecting = phase === "connecting";
  return <WalletProgressDialog returnFocusRef={returnFocusRef} onClose={onClose} progress={open && phase ? {
    title: "Create workspace",
    checkingLabel: phase === "checking" ? "Checking workspace details" : undefined,
    heading: sending ? "Submitting your request" : connecting ? "Connect your wallet" : "Sign in your wallet",
    description: sending
      ? "Sending your request to the Orbs team for approval within 48 hours."
      : "Confirm your DEX ID and trading fee in your wallet. We’ll submit your signed request to the Orbs team for approval within 48 hours.",
    listLabel: "Workspace submission steps",
    rows: [{
      label: "Create and submit DEX ID",
      state: "active",
      status: sending ? "Submitting…" : connecting ? "Connecting…" : "Signing…",
    }],
  } : null} />;
}
