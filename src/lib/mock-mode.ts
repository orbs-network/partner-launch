// Fix the execution mode for this document so navigation during signing cannot enable a live action.
export const mockMode = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("mock") === "true";
