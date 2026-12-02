import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeFunctionData, padHex, parseUnits } from "viem";
import { createServer } from "vite";

test("a recovered deposit must credit the same wallet, contract and configured amount", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  try {
    const { matchesTradingDeposit, PERPS_DEPOSIT_AMOUNT } = await vite.ssrLoadModule("/src/features/onboarding/perps-deposit.ts");
    const { depositAbi } = await vite.ssrLoadModule("/src/features/onboarding/funding.ts");
    const payer = "0x1111111111111111111111111111111111111111";
    const rollup = "0x2222222222222222222222222222222222222222";
    const other = "0x3333333333333333333333333333333333333333";
    assert.equal(PERPS_DEPOSIT_AMOUNT, "0.1");
    const amount = parseUnits(PERPS_DEPOSIT_AMOUNT, 6);
    const input = encodeFunctionData({ abi: depositAbi, functionName: "depositForAccount", args: [padHex(payer, { size: 32 }), amount] });
    const tx = { from: payer, to: rollup, input };
    assert.equal(matchesTradingDeposit(tx, payer, rollup, amount), true);
    assert.equal(matchesTradingDeposit({ ...tx, from: other }, payer, rollup, amount), false);
    assert.equal(matchesTradingDeposit({ ...tx, to: other }, payer, rollup, amount), false);
    assert.equal(matchesTradingDeposit(tx, other, rollup, amount), false);
    assert.equal(matchesTradingDeposit(tx, payer, rollup, amount + 1n), false);
    assert.equal(matchesTradingDeposit({ ...tx, input: "0x" }, payer, rollup, amount), false);
  } finally { await vite.close(); }
});

test("balance check blocks an insufficient deposit and skips unnecessary approval", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  try {
    const { depositNeedsApproval, InsufficientDepositBalanceError } = await vite.ssrLoadModule("/src/features/onboarding/perps-deposit.ts");
    const preflight = { target: { decimals: 6 }, balance: 100_000n, allowance: 0n };
    assert.equal(depositNeedsApproval(preflight), true);
    assert.equal(depositNeedsApproval({ ...preflight, allowance: 100_000n }), false);
    assert.throws(() => depositNeedsApproval({ ...preflight, balance: 99_999n }), InsufficientDepositBalanceError);
  } finally { await vite.close(); }
});

test("confirmed deposit progress survives affiliate edits and draft restoration", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  try {
    const { initialDraft } = await vite.ssrLoadModule("/src/features/onboarding/state/draft.ts");
    const { sanitizeDraft, selectDraft } = await vite.ssrLoadModule("/src/features/onboarding/state/hydration.ts");
    const { getStepError } = await vite.ssrLoadModule("/src/features/onboarding/validation.ts");
    const { FUNDING_STEP, PARTNER_STEP } = await vite.ssrLoadModule("/src/features/onboarding/onboarding-steps.ts");
    const { TERMS_VERSION } = await vite.ssrLoadModule("/src/features/onboarding/terms-policy.ts");
    const payer = "0x1111111111111111111111111111111111111111";
    const deposit = { hash: `0x${"1".repeat(64)}`, payer, chainId: 42161 };
    const draft = { ...initialDraft, step: PARTNER_STEP, launchPath: "creator", integrationMode: "ui", chainIds: [42161], chainId: 42161, revenueWallet: payer, perpsDepositScope: "deposit-scope-1", perpsDeposit: deposit, termsAcceptedVersion: TERMS_VERSION };
    assert.equal(getStepError(FUNDING_STEP, draft), undefined);
    assert.equal(getStepError(FUNDING_STEP, { ...draft, partnerName: "different-id" }), undefined);
    assert.match(getStepError(FUNDING_STEP, { ...draft, chainIds: [8453] }), /deposit/i);
    const restored = sanitizeDraft(selectDraft(draft));
    assert.deepEqual(restored.perpsDeposit, deposit);
    assert.equal(restored.perpsDepositScope, "deposit-scope-1");
    assert.equal(restored.step, PARTNER_STEP);
    assert.ok(getStepError(FUNDING_STEP, { ...draft, perpsDepositScope: undefined }));
  } finally { await vite.close(); }
});

test("deposit network and target checks start together before any contract reads", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  const originalFetch = globalThis.fetch;
  try {
    const { fetchDepositPreflight } = await vite.ssrLoadModule("/src/features/onboarding/perps-deposit.ts");
    const { createConfig } = await import("wagmi");
    const { custom } = await import("viem");
    const { arbitrum } = await import("viem/chains");
    let releaseChain;
    let targetStarted = false;
    const chain = new Promise(resolve => { releaseChain = resolve; });
    const config = createConfig({ chains: [arbitrum], transports: { [arbitrum.id]: custom({ request: async ({ method }) => { if (method === "eth_chainId") return chain; throw new Error("unexpected contract read"); } }) } });
    globalThis.fetch = async () => { targetStarted = true; return new Response(null, { status: 503 }); };
    const pending = fetchDepositPreflight(config, arbitrum.id, "0x1111111111111111111111111111111111111111");
    const failure = assert.rejects(pending, /configuration is unavailable/);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(targetStarted, true, "target lookup should not wait for the network check");
    releaseChain("0xa4b1");
    await failure;
  } finally { globalThis.fetch = originalFetch; await vite.close(); }
});

test("balance skip restores by network and choosing affiliate preserves reviewed terms", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  try {
    const { createStore } = await import("zustand/vanilla");
    const { createOnboardingState } = await vite.ssrLoadModule("/src/features/onboarding/state/actions.ts");
    const { initialDraft } = await vite.ssrLoadModule("/src/features/onboarding/state/draft.ts");
    const { sanitizeDraft, selectDraft } = await vite.ssrLoadModule("/src/features/onboarding/state/hydration.ts");
    const { getStepError } = await vite.ssrLoadModule("/src/features/onboarding/validation.ts");
    const { FUNDING_STEP, PARTNER_STEP } = await vite.ssrLoadModule("/src/features/onboarding/onboarding-steps.ts");
    const { TERMS_VERSION } = await vite.ssrLoadModule("/src/features/onboarding/terms-policy.ts");
    const payer = "0x1111111111111111111111111111111111111111";
    const draft = { ...initialDraft, step: PARTNER_STEP, launchPath: "creator", integrationMode: "ui", chainIds: [42161], chainId: 42161, revenueWallet: payer, termsAcceptedVersion: TERMS_VERSION, perpsBalanceSkip: { payer, chainId: 42161 } };
    assert.equal(getStepError(FUNDING_STEP, draft), undefined);
    assert.ok(getStepError(FUNDING_STEP, { ...draft, chainIds: [8453] }));
    const restored = sanitizeDraft(selectDraft(draft));
    assert.deepEqual(restored.perpsBalanceSkip, draft.perpsBalanceSkip);
    assert.equal(restored.step, PARTNER_STEP);
    const store = createStore(createOnboardingState);
    store.setState(draft);
    store.getState().setDexName("fresh_affiliate");
    assert.equal(store.getState().termsAcceptedVersion, TERMS_VERSION);
    store.getState().setRevenueWallet("0x2222222222222222222222222222222222222222");
    assert.equal(store.getState().termsAcceptedVersion, null);
  } finally { await vite.close(); }
});

test("existing-balance skip never bypasses an unsettled or recoverable deposit", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  const oldStorage = globalThis.localStorage;
  try {
    const { canUseExistingPerpsBalance } = await vite.ssrLoadModule("/src/features/onboarding/perps-deposit.ts");
    const values = new Map();
    globalThis.localStorage = { getItem: key => values.get(key) ?? null };
    const payer = "0x1111111111111111111111111111111111111111";
    const draft = { perpsDepositScope: "scope", partnerName: "affiliate" };
    assert.equal(canUseExistingPerpsBalance(draft, 42161, payer), true);
    assert.equal(canUseExistingPerpsBalance({ ...draft, perpsDeposit: { chainId: 42161, payer } }, 42161, payer), false);
    values.set(`perps-setup-deposit-v1:42161:${payer}:scope`, "submitting");
    assert.equal(canUseExistingPerpsBalance(draft, 42161, payer), false);
    assert.equal(canUseExistingPerpsBalance(draft, 8453, payer), true);
    values.set(`perps-setup-deposit-v1:42161:${payer}:affiliate`, `0x${"a".repeat(64)}`);
    assert.equal(canUseExistingPerpsBalance({ partnerName: "affiliate" }, 42161, payer), false);
  } finally { if (oldStorage === undefined) delete globalThis.localStorage; else globalThis.localStorage = oldStorage; await vite.close(); }
});
