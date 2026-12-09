import assert from "node:assert/strict";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { existingAffiliateOptions } from "../src/features/onboarding/existing-affiliate-query";

const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const address = "0x1234567890123456789012345678901234567890";
const options = existingAffiliateOptions(address);
let calls = 0;
let resolveFetch!: (response: Response) => void;
let signal: AbortSignal | undefined;
const previousFetch = globalThis.fetch;
globalThis.fetch = async (_input, init) => { calls++; signal = init?.signal ?? undefined; return new Promise<Response>(resolve => { resolveFetch = resolve; }); };
try {
  const first = new QueryObserver(client, options);
  const unsubscribe = first.subscribe(() => {});
  await Promise.resolve();
  unsubscribe();
  assert.equal(signal?.aborted, false, "Unmounting Review must not abort the lookup");
  const second = new QueryObserver(client, options);
  const completed = new Promise<void>((resolve, reject) => {
    const stop = second.subscribe(result => { if (result.isSuccess) { try { assert.equal(result.data, "SAVEDCODE"); resolve(); } catch (error) { reject(error); } finally { stop(); } } });
  });
  assert.equal(calls, 1, "Remount should reuse the in-flight lookup");
  resolveFetch(new Response(JSON.stringify({ createdCode: "savedcode" }), { status: 200 }));
  await completed;
  assert.equal(client.getQueryData(existingAffiliateOptions("0x1111111111111111111111111111111111111111").queryKey), undefined);
  assert.equal(await client.fetchQuery(existingAffiliateOptions(address)), "SAVEDCODE");
  assert.equal(calls, 1);
  console.log("Referral lookup survives remount and remains scoped to the wallet.");
  let attempts = 0;
  globalThis.fetch = async () => ++attempts <= 4
    ? new Response(JSON.stringify({ error: "Unavailable" }), { status: 503 })
    : new Response(JSON.stringify({ createdCode: null }), { status: 200 });
  const retryOptions = { ...existingAffiliateOptions("0x1111111111111111111111111111111111111111"), retryDelay: 0 };
  await assert.rejects(() => client.fetchQuery(retryOptions), /Could not check your Dex ID/);
  assert.equal(attempts, 4, "Transient failures get three retries after the first request");
  assert.equal(await client.fetchQuery(retryOptions), null);
  assert.equal(attempts, 5);
  console.log("A failed lookup retries automatically and can be retried manually.");
} finally { globalThis.fetch = previousFetch; client.clear(); }

const { fetchRead } = await import("../src/lib/fetch-read");
const originalTimeout = AbortSignal.timeout;
const deadlines: number[] = [];
AbortSignal.timeout = (milliseconds: number) => { deadlines.push(milliseconds); return new AbortController().signal; };
try {
  let reads = 0;
  const transient = (async () => ++reads === 1 ? new Response(null, { status: 503 }) : new Response("ok")) as typeof fetch;
  assert.equal((await fetchRead("https://example.test", {}, transient)).status, 200);
  assert.equal(reads, 2);
  assert.deepEqual(deadlines, [7000, 7000]);
  reads = 0;
  const badRequest = (async () => { reads++; return new Response(null, { status: 400 }); }) as typeof fetch;
  assert.equal((await fetchRead("https://example.test", {}, badRequest)).status, 400);
  assert.equal(reads, 1);
  await assert.rejects(() => fetchRead("https://example.test", { method: "POST" }, transient), /Only read requests/);
  reads = 0;
  assert.equal((await fetchRead("https://example.test", { method: "POST" }, transient, true)).status, 200);
  assert.equal(reads, 2, "Explicitly read-only POST queries can be retried");
  assert.deepEqual(deadlines, [7000, 7000, 7000, 15000, 15000], "Read-only POST attempts use their longer deadline");
  const cancelled = new AbortController(); cancelled.abort();
  reads = 0;
  await assert.rejects(() => fetchRead("https://example.test", { signal: cancelled.signal }, badRequest));
  assert.equal(reads, 0);
  console.log("Read requests use seven-second attempts, retry transient failures once, and respect cancellation.");
} finally { AbortSignal.timeout = originalTimeout; }

const { randomUUID } = await import("node:crypto");
const { generateDexId, isGeneratedDexId, isStoredAffiliateId, validateAffiliateId, isReferralCode } = await import("../src/features/onboarding/affiliate-id");
const { referralCodeStatus, walletCreatedCode } = await import("../server/referral-registry");
const uuid = randomUUID().toUpperCase();
const fullHex = uuid.replaceAll("-", "");
const dexId = generateDexId(uuid);
assert.match(dexId, /^[A-F0-9]{30}$/);
assert.equal(dexId, generateDexId(fullHex));
assert.ok(isGeneratedDexId(dexId));
assert.ok(isGeneratedDexId(generateDexId()));
assert.equal(validateAffiliateId(dexId), undefined);
assert.equal(validateAffiliateId("LEGACY_CODE"), undefined);
assert.ok(isReferralCode(dexId));
for (const tooLong of [uuid, fullHex, "A".repeat(31)]) {
  assert.ok(validateAffiliateId(tooLong));
  assert.equal(isReferralCode(tooLong), false);
}
assert.ok(isStoredAffiliateId(fullHex));
const { normalizeWorkspaceEdit } = await import("../src/features/pending-requests/workspace-edit");
const edit = { product: "perps", partnerId: "a".repeat(30), appName: "Example", url: "", wallet: address, fee: 0, chainId: 42161, integrationMode: "ui" };
assert.equal(normalizeWorkspaceEdit(edit).partnerId, edit.partnerId);
assert.throws(() => normalizeWorkspaceEdit({ ...edit, partnerId: "a".repeat(31) }), /30 characters/);
const { createIntegrationPrompt } = await import("../src/features/onboarding/integration-prompt");
assert.ok(createIntegrationPrompt({ affiliateId: dexId }).includes(`VITE_DEX_ID=${dexId}`));
assert.ok(!createIntegrationPrompt({ affiliateId: fullHex }).includes(fullHex));
const registry = (async () => Response.json({ valid: false, code: dexId, partnerId: "global" })) as typeof fetch;
assert.deepEqual(await referralCodeStatus(dexId, registry, 42161), { registered: false });
const wallet = (async () => Response.json({ createdCode: { code: dexId } })) as typeof fetch;
assert.equal(await walletCreatedCode(address, wallet), dexId);
const { findAvailableUuid } = await import("../server/affiliate-availability");
const candidates = [randomUUID(), randomUUID()];
let index = 0;
assert.equal(await findAvailableUuid(async value => value === generateDexId(candidates[0]), () => candidates[index++]), generateDexId(candidates[1]));
console.log("New Dex IDs and replacement candidates fit the 30-character referral limit.");

const { createActiveDraftStorage } = await import("../src/features/onboarding/state/active-draft-storage");
const { initialDraft } = await import("../src/features/onboarding/state/draft");
const oldDraft = { ...initialDraft, partnerName: fullHex, affiliateSource: "generated" as const };
const backing = { getItem: () => ({ state: oldDraft }), setItem() {}, removeItem() {} };
const storage = createActiveDraftStorage(backing)!;
const restored = (await storage.getItem("draft"))!.state;
assert.equal(restored.partnerName, dexId);
assert.equal(restored.perpsDepositScope, fullHex);
assert.equal((await storage.getItem("draft"))!.state.partnerName, dexId);
for (const source of ["custom", "wallet"] as const) {
  const stored = { state: { ...oldDraft, affiliateSource: source } };
  const retained = createActiveDraftStorage({ ...backing, getItem: () => stored })!;
  assert.equal(await retained.getItem("draft"), stored);
}
console.log("Unfinished generated UUIDs shorten deterministically and retain their original deposit recovery scope.");

const { checkAffiliateAvailability } = await import("../src/features/onboarding/perps-affiliate");
const referralClient = new QueryClient();
const reads: URL[] = [];
const savedFetch = globalThis.fetch;
globalThis.fetch = async input => {
  const url = new URL(String(input), "http://localhost");
  reads.push(url);
  return Response.json({});
};
try {
  const check = (chainId: number) => checkAffiliateAvailability(referralClient, chainId, address, dexId);
  const warmup = referralClient.prefetchQuery(options);
  assert.equal(await check(42161), false);
  await warmup;
  // An empty result from an earlier setup step remains usable after the previous 30s window.
  referralClient.setQueryData(options.queryKey, null, { updatedAt: Date.now() - 60_000 });
  assert.equal(await check(8453), false);
  assert.equal(await check(56), false);
  assert.deepEqual(reads.map(url => url.pathname + url.search), [`/api/perps-referral?address=${address}`]);
  referralClient.setQueryData(options.queryKey, dexId);
  assert.equal(await check(42161), true);
  referralClient.setQueryData(options.queryKey, "EXISTING");
  await assert.rejects(() => check(56), /already has Dex ID/);
  assert.equal(reads.length, 1);
  console.log("Prefetch and submission share one address-only referral lookup across networks, including an empty result.");
} finally { globalThis.fetch = savedFetch; referralClient.clear(); }

const { fetchAffiliateStatus, fetchApiAffiliateStatus } = await import("../src/features/onboarding/affiliate-status");
try {
  const website = "https://dex.example/trade";
  for (const registered of [false, true]) {
    for (const corsAllowed of [false, true]) {
      globalThis.fetch = async input => {
        const url = new URL(String(input), "http://localhost");
        assert.equal(url.searchParams.get("id"), "DEX");
        assert.equal(url.searchParams.get("website"), website);
        assert.equal(url.searchParams.get("chainId"), "42161");
        return Response.json({ registered, corsAllowed });
      };
      assert.deepEqual(await fetchAffiliateStatus("DEX", website, undefined, 42161), { registered, active: registered && corsAllowed });
    }
  }
  globalThis.fetch = async () => Response.json({ registered: true, corsAllowed: false });
  assert.deepEqual(await fetchAffiliateStatus("DEX"), { registered: true, active: false });
  globalThis.fetch = async () => Response.json({ registered: true, corsAllowed: null });
  assert.deepEqual(await fetchAffiliateStatus("DEX", website), { registered: true, active: false, accessUnavailable: true });
  const { isCorsOriginAllowed } = await import("../server/affiliate-availability");
  for (const allowed of ["*", "https://other.example", "https://dex.example"]) {
    assert.equal(await isCorsOriginAllowed(website, async (url, init) => {
      assert.equal(String(url), "https://perps-api.orbs.network/api/v1/config");
      assert.equal(new Headers(init?.headers).get("origin"), "https://dex.example");
      return new Response(null, { headers: { "Access-Control-Allow-Origin": allowed } });
    }), allowed === "https://dex.example");
  }
  globalThis.fetch = async () => new Response(null, { status: 503 });
  await assert.rejects(fetchAffiliateStatus("DEX"), /status unavailable/);
  globalThis.fetch = async () => Response.json({ registered: true, enabledChainIds: [42161] });
  assert.equal((await fetchApiAffiliateStatus("DEX", [42161])).active, true);
  assert.equal((await fetchApiAffiliateStatus("DEX", [8453])).active, false);
  console.log("DEX ID registration, exact website origin, and API network readiness are checked independently.");
} finally { globalThis.fetch = previousFetch; }

const { manualReferralDetails } = await import("../server/manual-referral");
const { referralTypedData } = await import("../src/features/onboarding/affiliate-authorization");
const { privateKeyToAccount, generatePrivateKey } = await import("viem/accounts");
const signer = privateKeyToAccount(generatePrivateKey());
const contract = "0x1111111111111111111111111111111111111111";
const signedAt = Date.now();
const referral = { timestamp: signedAt, signature: await signer.signTypedData(referralTypedData(42161, contract, signer.address, dexId, signedAt)) };
try {
  globalThis.fetch = async input => {
    const url = new URL(String(input));
    assert.equal(url.pathname, "/api/v1/partner-registry");
    return Response.json({ schemaVersion: 1, lanes: [{ partnerId: "global", chainId: 42161, status: "enabled", contractAddress: contract, collateralAddress: address, collateralDecimals: 6 }] });
  };
  await assert.rejects(manualReferralDetails(42161, signer.address, "A".repeat(31), referral), /30 characters/);
  const note = await manualReferralDetails(42161, signer.address, dexId, referral);
  assert.deepEqual(JSON.parse(note.split("\n").at(-1)!), { user: signer.address, partnerId: "global", code: dexId, ...referral });
  assert.ok(note.includes(new Date(signedAt + 300_000).toISOString()));
  await assert.rejects(manualReferralDetails(42161, address, dexId, referral), /does not match/);
  await assert.rejects(manualReferralDetails(42161, signer.address, "DIFFERENT", referral), /does not match/);
  await assert.rejects(manualReferralDetails(42161, signer.address, dexId, { ...referral, timestamp: signedAt - 300_001 }), /expired/);
  await assert.rejects(manualReferralDetails(42161, signer.address, dexId, undefined), /Sign the DEX ID/);
  console.log("Manual referral handoffs verify the signed code and owner, preserve the registration payload, and reject expired signatures.");
} finally { globalThis.fetch = previousFetch; }

await import("./affiliate-open-interest");

await import("./subpartner-registration");
await import("./perps-pending-request");

await import("./deposit-target-rotation");
