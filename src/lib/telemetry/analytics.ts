import { SETUPS_PATH } from "@/config/routes";
import { mockMode } from "../mock-mode.js";
import { errorFields, publicFields, type StoryFields } from "./event-fields.js";
export type { StoryFields } from "./event-fields.js";

const endpoint = "https://bi.orbs.network/putes/partner-portal";
type Category = "app" | "setup" | "api" | "wallet" | "deposit" | "runtime" | "query";
type Outcome = "info" | "request" | "success" | "failed";
type Product = NonNullable<StoryFields["product"]>;

interface Session {
  id: string;
  startedAt: number;
  navigationType?: string;
  step: number;
  page: ReturnType<typeof readPage>;
  screen?: { product?: Product; step: string };
}
let walletContext: Pick<StoryFields, "walletAddress" | "walletConnector"> & { walletChainId?: number } = {};
let session: Session | undefined;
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
  let selection = "";
  if (/^\/(?:admin\/workspaces?|workspaces)\/[^/]+\/?$/.test(pathname)) {
    name = params.get("section") === "analytics" ? "admin-workspace-analytics" : "admin-workspace";
    selection = pathname;
  } else if (pathname === "/admin" || params.get("admin") === "true") name = "admin";
  else if (pathname === SETUPS_PATH) {
    name = params.get("section") === "analytics" ? "workspace-analytics" : params.has("id") ? "workspace-overview" : "workspaces";
    selection = params.get("id") ?? "";
  } else if (pathname === "/") {
    const page = params.get("page");
    name = page === "analytics" || page === "workspace" ? page : product ? `setup-${product}` : "portal";
  }
  // The selection is used only to detect navigation between two workspaces in memory.
  return { name, product, key: JSON.stringify([name, product, selection]) };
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
  const payload = {
    product: s.page.product, ...walletContext, ...s.screen, ...publicFields(details), siteOrigin: window.location.origin, navigationType: s.navigationType,
    _id: eventId, eventId, sessionId: s.id, storyId: s.id, storyStep: step,
    storyEvent: `${step}:${event}`, event, eventAction: action, eventCategory: category, eventOutcome: outcome,
    operationId, durationMs, page: s.page.name, sessionStartedAt: s.startedAt, sessionStartedAtIso: new Date(s.startedAt).toISOString(),
    sessionElapsedMs: now - s.startedAt, timestampIso: iso, "@timestamp": iso, version: 0.4,
  };
  void fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload), credentials: "omit", referrerPolicy: "no-referrer", keepalive: true })
    .then(response => { if (!response.ok) warnDelivery(response.status); }, () => warnDelivery());
}

// Async work can start before React effects. Always record the document visit first.
export function trackAppVisit() {
  if (typeof window === "undefined" || mockMode) return;
  try {
    const page = readPage();
    if (!session) {
      const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      session = { id: id(), startedAt: Math.floor(performance.timeOrigin || Date.now()), navigationType: navigation?.type, step: 0, page };
      send(session, "app-visit", "app", "visit", "info", {});
    } else if (page.key !== session.page.key) {
      session.page = page;
      session.screen = undefined;
      send(session, "page-visit", "app", "visit", "info", {});
    }
  } catch { /* Collection is best effort. */ }
}

function emit(event: string, category: Category, action: string, outcome: Outcome, details: StoryFields, operationId?: string, durationMs?: number) {
  try {
    trackAppVisit();
    if (session) send(session, event, category, action, outcome, details, operationId, durationMs);
  } catch { /* A collector failure must never affect a wallet action. */ }
}

export function trackEvent(action: string, category: Category, details: StoryFields = {}, outcome: Outcome = "info") {
  emit(action, category, action, outcome, details);
}

export function trackScreen(product: Product | undefined, step: string) {
  trackAppVisit();
  if (!session || (session.screen?.product === product && session.screen?.step === step)) return;
  session.screen = { product, step };
  trackEvent("setup-step", "setup", session.screen);
}

export function trackWallet(walletAddress?: string, walletChainId?: number, walletConnector?: string) {
  const previous = walletContext;
  if (previous.walletAddress === walletAddress && previous.walletChainId === walletChainId && previous.walletConnector === walletConnector) return;
  walletContext = { walletAddress, walletChainId, walletConnector };
  const action = !walletAddress ? "wallet-disconnected" : !previous.walletAddress ? "wallet-connected"
    : previous.walletAddress !== walletAddress ? "wallet-account-changed" : "wallet-network-changed";
  trackEvent(action, "wallet");
}

export function startOperation(action: string, category: Category, details: StoryFields = {}, requestEvent = action + "-request") {
  const operationId = id();
  const start = performance.now();
  let context = details;
  const report = (event: string, outcome: Outcome, extra?: StoryFields) =>
    emit(event, category, outcome === "request" ? requestEvent.replace(/-request$/, "") : action,
      outcome, { ...context, ...extra }, operationId, Math.round(performance.now() - start));
  report(requestEvent, "request");
  return {
    progress(next: string, extra?: StoryFields) { context = { ...context, ...extra, stage: next }; report(action + "-" + next, "info"); },
    success(extra?: StoryFields) { report(action + "-success", "success", extra); },
    failure(error: unknown, extra?: StoryFields) { report(action + "-failed", "failed", { ...errorFields(error), ...extra }); },
  };
}

export type StoryOperation = ReturnType<typeof startOperation>;

export async function trackOperation<T>(action: string, category: Category, fields: StoryFields,
  run: (operation: StoryOperation) => Promise<T>, summary?: (result: T) => StoryFields, requestEvent?: string): Promise<T> {
  const op = startOperation(action, category, fields, requestEvent);
  let result: T;
  try {
    result = await run(op);
  } catch (error) {
    op.failure(error);
    throw error;
  }
  let outcome: StoryFields | undefined;
  try { outcome = summary?.(result); } catch { /* A diagnostic must never change an acknowledged result. */ }
  op.success(outcome);
  return result;
}

export function trackSetupSubmission<T>(details: StoryFields, submit: () => Promise<T>, delivered?: (result: T) => boolean): Promise<T> {
  return trackOperation("submission", "setup", details, submit,
    result => ({ notificationDelivered: delivered?.(result) }), "deposit-step-submit-request");
}
