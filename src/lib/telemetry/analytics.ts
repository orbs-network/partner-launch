import { SETUPS_PATH } from "@/config/routes";
import { mockMode } from "../mock-mode.js";
import { errorFields, publicFields, type StoryFields } from "./event-fields.js";
export type { StoryFields } from "./event-fields.js";

const endpoint = "https://bi.orbs.network/putes/partner-portal";
type Category = "app" | "setup" | "deposit";
type Action = "submission" | "trading-deposit" | "spot-fee-transfer";
type Outcome = "info" | "request" | "success" | "failed";

interface Session {
  id: string;
  startedAt: number;
  navigationType?: string;
  step: number;
}
// A document owns its visit across React remounts and development hot reloads.
type PortalDocument = Document & { partnerPortalVisit?: Session };
let warned = false;

function id() {
  return globalThis.crypto?.randomUUID?.() ?? `${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;
}

function readPage() {
  const { pathname, search } = window.location;
  const params = new URLSearchParams(search);
  const candidate = params.get(pathname === SETUPS_PATH ? "product" : "setup");
  const product = candidate === "spot" || candidate === "perps" ? candidate : undefined;
  let name = "other";
  if (/^\/(?:admin\/workspaces?|workspaces)\/[^/]+\/?$/.test(pathname)) {
    name = params.get("section") === "analytics" ? "admin-workspace-analytics" : "admin-workspace";
  } else if (pathname === "/admin/deposits" || pathname === "/deposits") name = "admin-deposits";
  else if (pathname === "/admin" || pathname === "/admin/setups" || params.get("admin") === "true") name = "admin";
  else if (pathname === SETUPS_PATH) {
    name = params.get("section") === "analytics" ? "workspace-analytics" : params.has("id") ? "workspace-overview" : "workspaces";
  } else if (pathname === "/") {
    const page = params.get("page");
    name = page === "analytics" || page === "workspace" ? page : product ? `setup-${product}` : "portal";
  }
  return { name, product };
}

function warnDelivery(status?: number) {
  if (warned) return;
  warned = true;
  console.warn("Partner Portal analytics delivery failed", status ?? "network-error");
}

function send(s: Session, event: string, category: Category, action: string, outcome: Outcome, details: StoryFields,
  operationId?: string, durationMs?: number) {
  const now = Date.now();
  const iso = new Date(now).toISOString();
  const eventId = id();
  const step = ++s.step;
  const page = readPage();
  const payload = {
    product: page.product, ...publicFields(details), siteOrigin: window.location.origin, navigationType: s.navigationType,
    _id: eventId, eventId, sessionId: s.id, storyId: s.id, storyStep: step,
    storyEvent: `${step}:${event}`, event, eventAction: action, eventCategory: category, eventOutcome: outcome,
    operationId, durationMs, page: page.name, sessionStartedAt: s.startedAt, sessionStartedAtIso: new Date(s.startedAt).toISOString(),
    sessionElapsedMs: now - s.startedAt, timestampIso: iso, "@timestamp": iso, version: 0.4,
  };
  void fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload), credentials: "omit", referrerPolicy: "no-referrer", keepalive: true })
    .then(response => { if (!response.ok) warnDelivery(response.status); }, () => warnDelivery());
}

export function trackAppVisit() {
  if (typeof document === "undefined" || mockMode) return;
  const page = document as PortalDocument;
  if (page.partnerPortalVisit) return;
  try {
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const session = { id: id(), startedAt: Math.floor(performance.timeOrigin || Date.now()), navigationType: navigation?.type, step: 0 };
    page.partnerPortalVisit = session;
    send(session, "app-visit", "app", "visit", "info", {});
  } catch { /* Collection is best effort. */ }
}

function startOperation(action: Action, details: StoryFields) {
  const operationId = id();
  const start = performance.now();
  let context = details;
  function report(event: string, outcome: Outcome, extra?: StoryFields) {
    try {
      trackAppVisit();
      const session = typeof document !== "undefined" && (document as PortalDocument).partnerPortalVisit;
      if (session) send(session, event, action === "submission" ? "setup" : "deposit",
        outcome === "request" ? event.replace(/-request$/, "") : action, outcome, { ...context, ...extra },
        operationId, Math.round(performance.now() - start));
    } catch { /* Analytics cannot interrupt a payment or submission. */ }
  }
  report(action === "submission" ? "deposit-step-submit-request" : action + "-request", "request");
  return {
    progress(stage: string, extra?: StoryFields) { context = { ...context, ...extra, stage }; },
    broadcast(transactionHash: string) {
      context = { ...context, stage: "broadcast", transactionHash, paymentState: "pending" };
      report(action + "-broadcast", "info");
    },
    success(extra?: StoryFields) { report(action + "-success", "success", extra); },
    failure(error: unknown, extra?: StoryFields) { report(action + "-failed", "failed", { ...errorFields(error), ...extra }); },
  };
}

export type StoryOperation = ReturnType<typeof startOperation>;

async function trackOperation<T>(action: Action, fields: StoryFields, run: (op: StoryOperation) => Promise<T>,
  onResult: (op: StoryOperation, result: T) => void): Promise<T> {
  const op = startOperation(action, fields);
  let result: T;
  try {
    result = await run(op);
  } catch (error) {
    op.failure(error);
    throw error;
  }
  try { onResult(op, result); } catch { /* Preserve an acknowledged result if reporting fails. */ }
  return result;
}

export function trackTradingDeposit<T>(fields: StoryFields, run: (op: StoryOperation) => Promise<T>, receipt: (result: T) => StoryFields) {
  return trackOperation("trading-deposit", fields, run, (op, result) => op.success(receipt(result)));
}

// Only a Spot transfer broadcast in this document can produce a confirmation here.
const pendingSpotFees = new Map<string, StoryOperation>();

export function trackSpotFeeTransfer<T extends string>(fields: StoryFields, run: (op: StoryOperation) => Promise<T>) {
  return trackOperation("spot-fee-transfer", fields, run, (op, hash) => {
    pendingSpotFees.set(hash.toLowerCase(), op);
    op.broadcast(hash);
  });
}

export function settleSpotFee(hash: string, paymentState: "confirmed" | "invalid") {
  const key = hash.toLowerCase();
  const op = pendingSpotFees.get(key);
  if (!op) return;
  pendingSpotFees.delete(key);
  if (paymentState === "confirmed") op.success({ stage: "confirmation", paymentState });
  else op.failure(undefined, { stage: "confirmation", paymentState, reason: "transaction-failed" });
}

export function trackSetupSubmission<T>(fields: StoryFields, submit: () => Promise<T>, delivered: (result: T) => boolean) {
  return trackOperation("submission", fields, submit, (op, result) => op.success({ notificationDelivered: delivered(result) }));
}
