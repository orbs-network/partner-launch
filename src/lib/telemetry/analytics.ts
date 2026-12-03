import { withTimeout } from "../abort-signal.js";
type Product = "perps" | "spot";
type StoryEvent = "app-visit" | "deposit-step-submit-request" | "submission-success" | "submission-failed";
export type StoryFields = { launchPath?: "creator" | "api"; policyVersion?: string; appName?: string; appUrl?: string; partnerId?: string; chainId?: number; dexUrl?: string;
  hasDexUrl?: boolean; feesWallet?: string; revenueWallet?: string; walletAddress?: string;
  integrationMode?: "ui" | "api" | "existing"; extraTradingFeePercent?: string; builderFeeTenthsBps?: number; policyAccepted?: boolean };
type EventDetails = StoryFields & { product: Product };

const endpoint = "https://bi.orbs.network/putes/partner-portal";
const sessionStartedAt = Date.now();
const sessionId = makeId();
let storyStep = 0;
let visitReported = false;

function makeId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;
}

function eventMetadata(event: StoryEvent) {
  if (event === "app-visit") return { eventCategory: "app", eventAction: "visit", eventOutcome: "info" };
  const outcome = event.endsWith("-failed") ? "failed" : event.endsWith("-success") ? "success" :
    event.endsWith("-request") ? "request" : "info";
  return { eventCategory: "setup", eventAction: event.replace(/-(request|success|failed)$/, ""), eventOutcome: outcome };
}

/** Explicit allowlist: setup values may be reported; signatures and signed messages never are. */
async function trackStory(event: StoryEvent, details: Partial<EventDetails> = {}): Promise<void> {
  const now = Date.now();
  const eventId = makeId();
  const step = ++storyStep;
  const payload = {
    _id: eventId, eventId, sessionId, storyId: sessionId, storyStep: step, storyEvent: `${step}:${event}`,
    event, ...eventMetadata(event), sessionStartedAt, sessionStartedAtIso: new Date(sessionStartedAt).toISOString(),
    sessionElapsedMs: now - sessionStartedAt, timestampIso: new Date(now).toISOString(),
    version: 0.3,
    product: details.product,
    chainId: details.chainId,
    appName: details.appName,
    partnerId: details.partnerId,
    appUrl: details.appUrl,
    dexUrl: details.dexUrl,
    hasDexUrl: details.hasDexUrl,
    feesWallet: details.feesWallet,
    revenueWallet: details.revenueWallet,
    walletAddress: details.walletAddress,
    launchPath: details.launchPath,
    integrationMode: details.integrationMode,
    extraTradingFeePercent: details.extraTradingFeePercent,
    builderFeeTenthsBps: details.builderFeeTenthsBps,
    policyAccepted: details.policyAccepted,
    policyVersion: details.policyVersion,
  };
  try {
    await fetch(endpoint, { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(payload), keepalive: true, signal: withTimeout() });
  } catch { /* Analytics must never interrupt setup. */ }
}

export async function trackAppVisit(): Promise<void> {
  if (visitReported) return;
  visitReported = true;
  await trackStory("app-visit");
}

/** The deposit step submits setup details. Its request event does not indicate a payment. */
export async function trackSetupSubmission<T>(details: EventDetails, submit: () => Promise<T>): Promise<T> {
  void trackStory("deposit-step-submit-request", details);
  try {
    const result = await submit();
    void trackStory("submission-success", details);
    return result;
  } catch (error) {
    void trackStory("submission-failed", details);
    throw error;
  }
}
