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
    title: "Create workspace",
    heading: signing ? "Sign with the wallet that paid the fee" : "Submitting your workspace",
    description: signing
      ? "Confirm workspace details."
      : "Verifying your signature and submitting your Spot workspace.",
    listLabel: "Workspace submission progress",
    rows: [{ label: "Create workspace", state: "active", status: signing ? "Awaiting signature" : "Submitting…" }],
  } : null} />;
}
