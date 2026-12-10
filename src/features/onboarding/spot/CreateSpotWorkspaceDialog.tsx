import type { RefObject } from "react";
import { WalletProgressDialog } from "../components/WalletProgressDialog";
import type { SpotSubmissionPhase } from "./useSpotSubmission";

export function CreateSpotWorkspaceDialog({ phase, onClose, returnFocusRef }: {
  phase: SpotSubmissionPhase | null;
  onClose: () => void;
  returnFocusRef: RefObject<HTMLElement | null>;
}) {
  const signing = phase === "signing";
  return <WalletProgressDialog onClose={onClose} returnFocusRef={returnFocusRef} progress={phase ? {
    title: "Submit workspace",
    heading: signing ? "Sign in wallet" : "Submitting your workspace",
    description: signing
      ? "This will connect your new DEX to the Spot trading engine."
      : "Verifying your signature and submitting your Spot workspace.",
    listLabel: "Workspace submission progress",
    rows: [{ label: "Submit workspace", state: "active", status: signing ? "Awaiting signature" : "Submitting…" }],
  } : null} />;
}
