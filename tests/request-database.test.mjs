import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "vite";
import { newDb, DataType } from "pg-mem";
import { privateKeyToAccount } from "viem/accounts";
import { createHash } from "node:crypto";

test("session authentication continues after removing its unused creation timestamp", async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  const memory = newDb();
  const { Pool } = memory.adapters.createPg();
  const database = new Pool();
  try {
    memory.public.none("CREATE TABLE portal_sessions (token_hash text PRIMARY KEY, wallet_address text NOT NULL, kind text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL)");
    const account = privateKeyToAccount(`0x${"3".repeat(64)}`), token = "a".repeat(64);
    await database.query("INSERT INTO portal_sessions (token_hash, wallet_address, kind, expires_at) VALUES ($1, $2, 'wallet', $3)", [createHash("sha256").update(token).digest("hex"), account.address.toLowerCase(), new Date(Date.now() + 60_000)]);
    await database.query(await readFile("migrations/016_remove_unused_session_created_at.sql", "utf8"));
    const { authenticateWallet } = await server.ssrLoadModule("/server/wallet-session.ts");
    const request = { headers: { cookie: `portal_wallet_session=${token}` }, socket: {} };
    assert.equal(await authenticateWallet(request, {}, undefined, "wallet", database), account.address);
    assert.equal((await database.query("SELECT 1 FROM information_schema.columns WHERE table_name = 'portal_sessions' AND column_name = 'created_at'")).rowCount, 0);
  } finally { await database.end(); await server.close(); }
});

test("owner wallets validate, retain partial drafts, and reject duplicate addresses", async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  try {
    const { validateOwnerWallets, normalizeOwnerWallets, restoreOwnerWallets } = await server.ssrLoadModule("/src/features/onboarding/owner-wallets.ts");
    const address = "0x00000000000000000000000000000000000000ab";
    assert.equal(validateOwnerWallets([]), undefined);
    assert.ok(validateOwnerWallets([""]));
    assert.ok(validateOwnerWallets(["0x0000000000000000000000000000000000000000"]));
    assert.ok(validateOwnerWallets([address, address.toUpperCase().replace("0X", "0x")]));
    assert.equal(validateOwnerWallets([address]), undefined);
    assert.deepEqual(normalizeOwnerWallets([` ${address} `]), [address]);
    assert.deepEqual(restoreOwnerWallets(["0x12"]), ["0x12"]);
  } finally { await server.close(); }
});

test("hidden owner wallets in an older Spot draft do not block or accompany a new submission", async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  const originalFetch = globalThis.fetch;
  try {
    const { emptySpotDraft, restoreSpotDraft, spotStepError } = await server.ssrLoadModule("/src/features/onboarding/spot/spot-setup.ts");
    const { submitSpot } = await server.ssrLoadModule("/src/features/onboarding/spot/submit-spot.ts");
    const draft = restoreSpotDraft({ ...emptySpotDraft(), appName: "Sample Dex", ownerWallets: ["partially entered"] });
    assert.equal(spotStepError("app", draft), undefined);
    let body;
    globalThis.fetch = async (_url, options) => { body = JSON.parse(options.body); return { ok: true, json: async () => ({ delivered: true, submittedAt: new Date().toISOString() }) }; };
    await submitSpot(draft, "0x0000000000000000000000000000000000000001", { requestId: crypto.randomUUID(), accessToken: "a".repeat(64) });
    assert.equal("ownerWallets" in body, false);
  } finally { globalThis.fetch = originalFetch; await server.close(); }
});

test("Spot App ID checks and submission report an existing ID", async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  const originalFetch = globalThis.fetch;
  try {
    const { spotAppIdExists } = await server.ssrLoadModule("/src/features/onboarding/spot/spot-app-id-availability.ts");
    const { submitSpot, SpotAppIdTakenError } = await server.ssrLoadModule("/src/features/onboarding/spot/submit-spot.ts");
    const { emptySpotDraft } = await server.ssrLoadModule("/src/features/onboarding/spot/spot-setup.ts");
    globalThis.fetch = async () => new Response(JSON.stringify({ appId: "sampleDex", exists: true }), { status: 200 });
    assert.equal(await spotAppIdExists("Sample Dex"), true);
    globalThis.fetch = async () => new Response(JSON.stringify({ appId: "different", exists: false }), { status: 200 });
    await assert.rejects(spotAppIdExists("Sample Dex"));
    globalThis.fetch = async () => new Response(JSON.stringify({ code: "spot_app_id_taken", error: "Already exists" }), { status: 409 });
    await assert.rejects(submitSpot({ ...emptySpotDraft(), appName: "Sample Dex" }, "0x0000000000000000000000000000000000000001", { requestId: crypto.randomUUID(), accessToken: "a".repeat(64) }), SpotAppIdTakenError);
  } finally { globalThis.fetch = originalFetch; await server.close(); }
});

test("duplicate Partner ID database conflicts are reported for both products", async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  const oldToken = process.env.SPOT_TELEGRAM_BOT_TOKEN, oldChat = process.env.SPOT_TELEGRAM_CHAT_ID;
  try {
    process.env.SPOT_TELEGRAM_BOT_TOKEN = "123:test_token"; process.env.SPOT_TELEGRAM_CHAT_ID = "123";
    const { setupNotificationHandler } = await server.ssrLoadModule("/server/setup-notification.ts");
    let status, payload, calls = 0;
    const response = { setHeader() {}, writeHead(code) { status = code; return this; }, end(value) { payload = JSON.parse(value); } };
    const database = { connect: async () => ({ query: async sql => { if (sql === "BEGIN" || sql === "ROLLBACK") return {}; calls++; throw Object.assign(new Error("duplicate"), { code: "23505", constraint: "portal_partner_id_unique" }); }, release() {} }) };
    for (const product of ["spot", "perps"]) {
      const record = { id: crypto.randomUUID(), product, partnerId: "sampleDex", accessToken: "a".repeat(64), details: { appName: "Sample Dex" } };
      await setupNotificationHandler({ method: "POST", headers: { host: "localhost:5173", origin: "http://localhost:5173", "content-type": "application/json" }, socket: { remoteAddress: "duplicate-test" }, body: {} }, response,
        { unavailable: "Unavailable", database, prepare: () => ({ text: "Test", submittedAt: new Date().toISOString(), record }) });
      assert.equal(status, 409);
      assert.equal(payload.code, product === "spot" ? "spot_app_id_taken" : "partner_id_taken");
    }
    assert.equal(calls, 2);
  } finally {
    if (oldToken === undefined) delete process.env.SPOT_TELEGRAM_BOT_TOKEN; else process.env.SPOT_TELEGRAM_BOT_TOKEN = oldToken;
    if (oldChat === undefined) delete process.env.SPOT_TELEGRAM_CHAT_ID; else process.env.SPOT_TELEGRAM_CHAT_ID = oldChat;
    await server.close();
  }
});

test("admin wallet proof is bound to allowlist, origin, and time", async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  const prior = process.env.PORTAL_ADMIN_WALLETS;
  try {
    const { adminSignInMessage, verifyAdminProof } = await server.ssrLoadModule("/server/admin-session.ts");
    const account = privateKeyToAccount(`0x${"1".repeat(64)}`);
    process.env.PORTAL_ADMIN_WALLETS = account.address;
    const base = { address: account.address, origin: "http://localhost:5173", issuedAt: new Date().toISOString(), nonce: crypto.randomUUID() };
    const proof = { ...base, signature: await account.signMessage({ message: adminSignInMessage(base) }) };
    const request = { headers: { host: "localhost:5173", origin: base.origin }, socket: {} };
    assert.equal(await verifyAdminProof(proof, request), account.address);
    assert.equal(await verifyAdminProof(proof, { ...request, headers: { ...request.headers, origin: "https://other.example" } }), undefined);
    assert.equal(await verifyAdminProof(proof, request, Date.now() + 6 * 60_000), undefined);
    process.env.PORTAL_ADMIN_WALLETS = "0x0000000000000000000000000000000000000001";
    assert.equal(await verifyAdminProof(proof, request), undefined);
  } finally {
    if (prior === undefined) delete process.env.PORTAL_ADMIN_WALLETS; else process.env.PORTAL_ADMIN_WALLETS = prior;
    await server.close();
  }
});

test("admin requests need a signed proof once, then use the session cookie", async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  const prior = process.env.PORTAL_ADMIN_WALLETS;
  try {
    const { adminRequestsHandler } = await server.ssrLoadModule("/server/admin-requests.ts");
    const { adminSignInMessage } = await server.ssrLoadModule("/server/admin-session.ts");
    const account = privateKeyToAccount(`0x${"2".repeat(64)}`);
    process.env.PORTAL_ADMIN_WALLETS = account.address;
    const sessions = new Map(), usedNonces = new Set();
    const database = { query: async (sql, values = []) => {
      if (sql.startsWith("SELECT wallet_address FROM portal_sessions")) {
        const row = sessions.get(values[0]);
        return { rows: row && row.kind === values[1] && row.expires > Date.now() ? [{ wallet_address: row.wallet }] : [], rowCount: row ? 1 : 0 };
      }
      if (sql.startsWith("DELETE")) return { rows: [], rowCount: 0 };
      if (sql.startsWith("INSERT INTO portal_used_proofs")) {
        if (usedNonces.has(values[0])) return { rows: [], rowCount: 0 };
        usedNonces.add(values[0]); return { rows: [{ nonce: values[0] }], rowCount: 1 };
      }
      if (sql.startsWith("INSERT INTO portal_sessions")) {
        sessions.set(values[0], { wallet: values[1], kind: values[2], expires: values[3].getTime() }); return { rows: [], rowCount: 1 };
      }
      if (sql.startsWith("SELECT details, product, status")) return { rows: [{ details: {}, product: "spot", status: "pending" }], rowCount: 1 };
      return sql.startsWith("SELECT") ? { rows: [], rowCount: 0 } : { rows: [{ id: "test" }], rowCount: 1 };
    } };
    async function call(body, { origin = "http://localhost:5173", cookie } = {}) {
      let status, payload, setCookie;
      const response = { setHeader(name, value) { if (name === "Set-Cookie") setCookie = value; }, getHeader() {},
        writeHead(code) { status = code; return this; }, end(value) { payload = JSON.parse(value); } };
      await adminRequestsHandler({ method: "POST", socket: {}, headers: { host: "localhost:5173", origin, "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body }, response, database);
      return { status, payload, cookie: setCookie?.[0]?.split(";")[0] };
    }
    const base = { address: account.address, origin: "http://localhost:5173", issuedAt: new Date().toISOString(), nonce: crypto.randomUUID() };
    const proof = { ...base, signature: await account.signMessage({ message: adminSignInMessage(base) }) };
    // The connected address alone is only a claim.
    assert.equal((await call({ address: account.address, action: "list" })).status, 401);
    const signedIn = await call({ address: account.address, action: "list", proof });
    assert.equal(signedIn.status, 200);
    assert.match(signedIn.cookie, /^portal_admin_session=[a-f\d]{64}$/);
    assert.equal((await call({ address: account.address, action: "approve", requestId: crypto.randomUUID(), version: 0 }, { cookie: signedIn.cookie })).status, 200);
    // A proof is accepted once; a replay without the cookie is refused.
    assert.equal((await call({ address: account.address, action: "list", proof })).status, 401);
    // Removing the wallet from the allowlist ends its session.
    process.env.PORTAL_ADMIN_WALLETS = "0x0000000000000000000000000000000000000001";
    assert.equal((await call({ address: account.address, action: "list" }, { cookie: signedIn.cookie })).status, 401);
    process.env.PORTAL_ADMIN_WALLETS = account.address;
    assert.equal((await call({ address: account.address, action: "list" }, { origin: "https://other.example", cookie: signedIn.cookie })).status, 403);
  } finally {
    if (prior === undefined) delete process.env.PORTAL_ADMIN_WALLETS; else process.env.PORTAL_ADMIN_WALLETS = prior;
    await server.close();
  }
});

test("cancellation signature is scoped to the request, wallet, origin and time", async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  try {
    const { spotCancelMessage } = await server.ssrLoadModule("/src/features/pending-requests/spot-cancel-proof.ts");
    const { verifySpotCancelProof } = await server.ssrLoadModule("/server/spot-cancel-proof.ts");
    const account = privateKeyToAccount(`0x${"1".repeat(64)}`);
    const details = { address: account.address, origin: "http://localhost:5173", issuedAt: new Date().toISOString(), nonce: crypto.randomUUID(), requestId: crypto.randomUUID() };
    const proof = { ...details, signature: await account.signMessage({ message: spotCancelMessage(details) }) };
    const request = { headers: { host: "localhost:5173", origin: details.origin }, socket: {} };
    assert.equal(await verifySpotCancelProof(proof, request, details.requestId), account.address);
    assert.equal(await verifySpotCancelProof(proof, request, crypto.randomUUID()), undefined);
    assert.equal(await verifySpotCancelProof(proof, { ...request, headers: { ...request.headers, origin: "https://other.example" } }, details.requestId), undefined);
    assert.equal(await verifySpotCancelProof({ ...proof, issuedAt: new Date(Date.now() - 10 * 60_000).toISOString() }, request, details.requestId), undefined);
  } finally { await server.close(); }
});

test("request repository protects status and requires delivery before approval", async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  const memory = newDb();
  memory.public.registerFunction({ name: "length", args: [DataType.text], returns: DataType.integer, implementation: value => value.length });
  memory.public.registerFunction({ name: "jsonb_typeof", args: [DataType.jsonb], returns: DataType.text, implementation: value => Array.isArray(value) ? "array" : typeof value });
  const { Pool } = memory.adapters.createPg();
  const database = new Pool();
  try {
    memory.public.none(await readFile("migrations/001_setup_requests.sql", "utf8"));
    memory.public.none(await readFile("migrations/002_request_wallet.sql", "utf8"));
    memory.public.none("ALTER TABLE portal_setup_requests ADD COLUMN partner_id text");
    memory.public.none("ALTER TABLE portal_setup_requests ADD COLUMN affiliate_id text");
    memory.public.none("CREATE UNIQUE INDEX portal_partner_id_unique ON portal_setup_requests (product, lower(partner_id))");
    const { saveSetupRequest, partnerIdExists, markRequestDelivered, getRequestStatus, approveSetupRequest, listWalletRequests } = await server.ssrLoadModule("/server/request-repository.ts");
    const { readRequest } = await server.ssrLoadModule("/src/features/pending-requests/request-record.ts");
    const { lockOwnedSpotRequest, cancelOwnedSpotRequest } = await server.ssrLoadModule("/server/spot-owner-authorization.ts");
    const { walletRequestsHandler } = await server.ssrLoadModule("/server/wallet-requests.ts");
    const id = crypto.randomUUID(), token = "a".repeat(64), admin = "0x0000000000000000000000000000000000000001";
    const coOwner = "0x0000000000000000000000000000000000000003";
    const networks = [{ id: 1, name: "Ethereum" }, { id: 42161, name: "Arbitrum One" }];
    const emptyOwnerRequest = { id: crypto.randomUUID(), accessToken: token, product: "perps", partnerId: null, ownerWallet: admin, ownerWallets: [], details: { appName: "No extra owners", ownerWallets: [] } };
    await saveSetupRequest(database, emptyOwnerRequest);
    assert.equal("ownerWallets" in (await database.query("SELECT details FROM portal_setup_requests WHERE id = $1", [emptyOwnerRequest.id])).rows[0].details, false);
    await saveSetupRequest(database, emptyOwnerRequest);
    const request = { id, accessToken: token, product: "spot", partnerId: "sampleDex", ownerWallet: admin, ownerWallets: [coOwner], details: { appName: "Sample Dex", feesWallet: admin, integrationMode: "ui", ownerWallets: [coOwner], contact: "private@example.com", spotNetworks: networks } };
    await saveSetupRequest(database, request);
    await saveSetupRequest(database, { ...request, details: { ...request.details, spotNetworks: [...networks, { id: 8453, name: "Base" }] } });
    assert.equal(await partnerIdExists(database, "SAMPLEDEX", "spot"), true);
    assert.equal(await partnerIdExists(database, "SAMPLEDEX", "perps"), false);
    await saveSetupRequest(database, { id: crypto.randomUUID(), accessToken: token, product: "perps", partnerId: "SAMPLEDEX", details: {} });
    await assert.rejects(saveSetupRequest(database, { id: crypto.randomUUID(), accessToken: token, product: "spot", partnerId: "SAMPLEDEX", details: {} }));
    await assert.rejects(saveSetupRequest(database, { ...request, ownerWallets: ["0x0000000000000000000000000000000000000004"] }));
    assert.equal(await getRequestStatus(database, id, token), undefined);
    assert.equal(await approveSetupRequest(database, id, admin), false);
    await markRequestDelivered(database, id, token);
    assert.equal((await listWalletRequests(database, "0x0000000000000000000000000000000000000002")).length, 0);
    const visible = await listWalletRequests(database, admin);
    assert.equal(visible.length, 1);
    assert.equal(visible[0].integrationMode, "ui");
    assert.deepEqual(visible[0].spotNetworks, networks);
    assert.deepEqual(readRequest(visible[0]).spotNetworks, networks);
    assert.equal(readRequest({ ...visible[0], spotNetworks: [{ id: 1, name: "Ethereum" }, { id: 1, name: "Duplicate" }] }), null);
    assert.equal((await listWalletRequests(database, coOwner)).length, 0);
    const teammateId = crypto.randomUUID();
    await saveSetupRequest(database, { id: teammateId, accessToken: token, product: "spot", partnerId: "teammateDex", ownerWallet: coOwner,
      ownerWallets: [admin], details: { appName: "Teammate Dex", feesWallet: admin, ownerWallets: [admin] } });
    await saveSetupRequest(database, { id: teammateId, accessToken: token, product: "spot", partnerId: "teammateDex", ownerWallet: coOwner,
      ownerWallets: [admin], details: { appName: "Teammate Dex", feesWallet: admin, ownerWallets: [admin], spotNetworks: networks } });
    await markRequestDelivered(database, teammateId, token);
    assert.deepEqual((await listWalletRequests(database, admin)).map(row => row.id), [id]);
    assert.deepEqual((await listWalletRequests(database, coOwner)).map(row => row.id), [teammateId]);
    assert.equal((await listWalletRequests(database, coOwner))[0].spotNetworks, undefined);
    async function queryAddress(address) {
      let status, body;
      const response = { setHeader() {}, writeHead(code) { status = code; return this; }, end(value) { body = JSON.parse(value); } };
      await walletRequestsHandler({ method: "POST", headers: { "content-type": "application/json" }, body: { address } }, response, database);
      return { status, body };
    }
    assert.deepEqual((await queryAddress(admin)).body.requests.map(row => row.id), [id]);
    assert.deepEqual((await queryAddress(coOwner)).body.requests.map(row => row.id), [teammateId]);
    assert.equal((await queryAddress("not an address")).status, 400);
    const client = await database.connect();
    try {
      assert.equal(await lockOwnedSpotRequest(client, id, coOwner), undefined);
      assert.equal(await cancelOwnedSpotRequest(client, id, coOwner), false);
      assert.equal(await lockOwnedSpotRequest(client, id, admin) !== undefined, true);
    } finally { client.release(); }
    assert.equal(visible[0].appName, "Sample Dex");
    assert.equal(visible[0].partnerId, "sampleDex");
    const storedSpot = await database.query("SELECT partner_id FROM portal_setup_requests WHERE id = $1", [id]);
    assert.equal(storedSpot.rows[0].partner_id, "sampleDex");
    const perpsId = crypto.randomUUID();
    await saveSetupRequest(database, { id: perpsId, accessToken: token, product: "perps", partnerId: "perpsPartner", details: { partnerId: "perpsPartner" } });
    const storedPerps = await database.query("SELECT partner_id FROM portal_setup_requests WHERE id = $1", [perpsId]);
    assert.equal(storedPerps.rows[0].partner_id, "perpsPartner");
    assert.equal("contact" in visible[0], false);
    assert.equal(await getRequestStatus(database, id, "b".repeat(64)), undefined);
    assert.equal(await getRequestStatus(database, id, token), "pending");
    assert.equal(await approveSetupRequest(database, id, admin), true);
    assert.equal(await getRequestStatus(database, id, token), "approved");
    assert.equal(await approveSetupRequest(database, id, admin), false);
  } finally { await database.end(); await server.close(); }
});

test("submission saves a delivered wallet request and retries do not resend", async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  const memory = newDb();
  memory.public.registerFunction({ name: "length", args: [DataType.text], returns: DataType.integer, implementation: value => value.length });
  memory.public.registerFunction({ name: "jsonb_typeof", args: [DataType.jsonb], returns: DataType.text, implementation: value => Array.isArray(value) ? "array" : typeof value });
  const { Pool } = memory.adapters.createPg();
  const database = new Pool();
  const originalFetch = globalThis.fetch, oldToken = process.env.SPOT_TELEGRAM_BOT_TOKEN, oldChat = process.env.SPOT_TELEGRAM_CHAT_ID;
  try {
    memory.public.none(await readFile("migrations/001_setup_requests.sql", "utf8"));
    memory.public.none(await readFile("migrations/002_request_wallet.sql", "utf8"));
    memory.public.none("ALTER TABLE portal_setup_requests ADD COLUMN partner_id text");
    memory.public.none("ALTER TABLE portal_setup_requests ADD COLUMN affiliate_id text");
    process.env.SPOT_TELEGRAM_BOT_TOKEN = "123:test_token"; process.env.SPOT_TELEGRAM_CHAT_ID = "123";
    let deliveries = 0;
    globalThis.fetch = async () => { deliveries++; return { ok: true, json: async () => ({ ok: true, result: { message_id: 1 } }) }; };
    const { setupNotificationHandler } = await server.ssrLoadModule("/server/setup-notification.ts");
    const { listWalletRequests } = await server.ssrLoadModule("/server/request-repository.ts");
    const owner = "0x0000000000000000000000000000000000000001";
    const record = { id: crypto.randomUUID(), product: "spot", partnerId: "example", accessToken: "a".repeat(64), ownerWallet: owner,
      details: { appName: "Example", feesWallet: owner, tradingFeeTenthsBps: 1000 } };
    const options = { database, unavailable: "Unavailable", prepare: () => ({ text: "Test", submittedAt: new Date().toISOString(), record }) };
    async function submit() {
      let status, body;
      const response = { setHeader() {}, writeHead(code) { status = code; return this; }, end(value) { body = JSON.parse(value); } };
      const request = { method: "POST", headers: { host: "localhost:5173", origin: "http://localhost:5173", "content-type": "application/json" }, socket: { remoteAddress: "test" }, body: {} };
      await setupNotificationHandler(request, response, options);
      return { status, body };
    }
    assert.equal((await submit()).status, 200);
    assert.equal((await submit()).status, 200);
    assert.equal(deliveries, 1);
    const stored = await database.query("SELECT details FROM portal_setup_requests WHERE id=$1", [record.id]);
    assert.equal("deposit" in stored.rows[0].details, false);
    const saved = await listWalletRequests(database, owner);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].tradingFeeTenthsBps, 1000);
  } finally {
    globalThis.fetch = originalFetch;
    if (oldToken === undefined) delete process.env.SPOT_TELEGRAM_BOT_TOKEN; else process.env.SPOT_TELEGRAM_BOT_TOKEN = oldToken;
    if (oldChat === undefined) delete process.env.SPOT_TELEGRAM_CHAT_ID; else process.env.SPOT_TELEGRAM_CHAT_ID = oldChat;
    await database.end(); await server.close();
  }
});

test("Perps app URL updates require the owner signature and reject stale proofs", async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  try {
    const { perpsAppUrlHandler } = await server.ssrLoadModule("/server/perps-app-url.ts");
    const { appUrlMessage } = await server.ssrLoadModule("/src/features/pending-requests/app-url-proof.ts");
    const owner = privateKeyToAccount(`0x${"1".repeat(64)}`);
    const other = privateKeyToAccount(`0x${"2".repeat(64)}`);
    const id = crypto.randomUUID();
    let version = 0, savedUrl = "";
    const database = { async query(sql, params) {
      assert.match(sql, /lower\(owner_wallet\) = lower\(\$2\)/);
      const [requestId, address, url, expected] = params;
      if (requestId !== id || address.toLowerCase() !== owner.address.toLowerCase() || expected !== version) return { rowCount: 0 };
      version++; savedUrl = url; return { rowCount: 1 };
    } };
    async function call(proof, origin = "http://localhost:5173") {
      let status, body;
      const response = { setHeader() {}, writeHead(code) { status = code; return this; }, end(value) { body = JSON.parse(value); } };
      const request = { method: "POST", headers: { host: "localhost:5173", origin, "content-type": "application/json" }, socket: {}, body: proof };
      await perpsAppUrlHandler(request, response, database);
      return { status, body };
    }
    async function sign(account, changes = {}) {
      const details = { address: account.address, origin: "http://localhost:5173", issuedAt: new Date().toISOString(), nonce: crypto.randomUUID(), requestId: id, appUrl: "https://app.example", version: 0, ...changes };
      return { ...details, signature: await account.signMessage({ message: appUrlMessage(details) }) };
    }
    const proof = await sign(owner);
    assert.equal((await call({ ...proof, appUrl: "https://attacker.example" })).status, 401);
    assert.equal((await call(await sign(other))).status, 409);
    assert.equal((await call(proof, "http://other.example")).status, 403);
    assert.equal((await call(proof)).status, 200);
    assert.equal(savedUrl, "https://app.example");
    assert.equal((await call(proof)).status, 409);
    assert.equal((await call(await sign(owner, { appUrl: "javascript:alert(1)", version: 1 }))).status, 400);
  } finally { await server.close(); }
});

test("Spot submission retains the chosen integration path", async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  const originalFetch = globalThis.fetch;
  try {
    const { submitSpot } = await server.ssrLoadModule("/src/features/onboarding/spot/submit-spot.ts");
    const { emptySpotDraft } = await server.ssrLoadModule("/src/features/onboarding/spot/spot-setup.ts");
    let sent;
    globalThis.fetch = async (_url, init) => {
      sent = JSON.parse(init.body);
      return new Response(JSON.stringify({ delivered: true, submittedAt: new Date().toISOString() }), { status: 200 });
    };
    const wallet = "0x0000000000000000000000000000000000000001";
    const draft = { ...emptySpotDraft(), integrationMode: "ui", appName: "Example", dexUrl: "https://old.example", feesWallet: wallet, policyAccepted: true };
    const snapshot = await submitSpot(draft, wallet, { requestId: crypto.randomUUID(), accessToken: "a".repeat(64) });
    assert.equal(sent.integrationMode, "ui");
    assert.equal(sent.dexUrl, draft.dexUrl);
    assert.equal(snapshot.dexUrl, draft.dexUrl);
    assert.equal(snapshot.integrationMode, "ui");
  } finally { globalThis.fetch = originalFetch; await server.close(); }
});

test("Spot payment credit belongs to its verified owner and Partner ID; retries reuse one claim", async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  const memory = newDb();
  memory.public.none("CREATE TABLE portal_setup_requests(id uuid PRIMARY KEY)");
  memory.public.none(await readFile(new URL("../migrations/009_spot_deployment_fees.sql", import.meta.url), "utf8"));
  const { Pool } = memory.adapters.createPg();
  const db = new Pool();
  const previousKey = process.env.SPOT_PAYMENT_RECEIPT_KEY;
  process.env.SPOT_PAYMENT_RECEIPT_KEY = "12".repeat(32);
  try {
    const { claimSpotFee, submissionToken } = await server.ssrLoadModule("/server/spot-fee-claim.ts");
    const id = crypto.randomUUID(), wallet = "0x" + "1".repeat(40);
    const record = { id, ownerWallet: wallet, partnerId: "exampleDex", accessToken: submissionToken(id) };
    await db.query("INSERT INTO portal_setup_requests VALUES ($1)", [id]);
    await db.query("INSERT INTO portal_partner_payments(product,id,owner_wallet,partner_id,recipient,chain_id,token_address,amount_raw,first_block) VALUES ('spot',$1,$2,'exampledex','recipient',42161,'usdc',100000000,10)", [id,wallet]);
    await assert.rejects(claimSpotFee(db, record));
    await db.query("UPDATE portal_partner_payments SET tx_hash='tx',log_index=1,verified_at=now() WHERE id=$1", [id]);
    await assert.rejects(claimSpotFee(db, { ...record, partnerId: "otherDex" }));
    await assert.rejects(claimSpotFee(db, { ...record, ownerWallet: "other" }));
    await claimSpotFee(db, record);
    await claimSpotFee(db, record);
    assert.equal((await db.query("SELECT request_id FROM portal_partner_payments")).rows[0].request_id, id);
  } finally {
    if (previousKey === undefined) delete process.env.SPOT_PAYMENT_RECEIPT_KEY; else process.env.SPOT_PAYMENT_RECEIPT_KEY = previousKey;
    await db.end(); await server.close();
  }
});

test("Spot fee verification checks the emitting token, transfer parties, exact units and intent block", async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  try {
    const { matchingFeeLog } = await server.ssrLoadModule("/server/spot-fee-chain.ts");
    const { FUNDING_TOKEN_ADDRESS } = await server.ssrLoadModule("/src/config/funding.ts");
    const { erc20Abi, encodeEventTopics, encodeAbiParameters } = await import("viem");
    const from = "0x" + "1".repeat(40), to = "0x" + "2".repeat(40);
    const topics = encodeEventTopics({abi: erc20Abi,eventName:"Transfer",args:{from,to}});
    const value = amount => encodeAbiParameters([{type:"uint256"}],[amount]);
    const log = { address: FUNDING_TOKEN_ADDRESS, topics, data:value(100000000n),logIndex:0,removed:false };
    const receipt = {status:"success", blockNumber:20n, logs:[log]};
    const intent = {owner_wallet:from,recipient:to,first_block:"20"};
    assert.equal(matchingFeeLog(receipt,intent),0);
    for(const invalid of [{status:"reverted"},{blockNumber:19n},{logs:[{...log,address:to}]},{logs:[{...log,data:value(99999999n)}]}])
      assert.equal(matchingFeeLog({...receipt,...invalid},intent),undefined);
    for(const invalid of [{owner_wallet:to},{recipient:from}])
      assert.equal(matchingFeeLog(receipt,{...intent,...invalid}),undefined);
  } finally { await server.close(); }
});

test("cancelling a partnership retains tombstones using a submission cookie or existing owner session", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  const memory = newDb();
  const { Pool } = memory.adapters.createPg();
  const database = new Pool();
  const token = process.env.SPOT_TELEGRAM_BOT_TOKEN, chat = process.env.SPOT_TELEGRAM_CHAT_ID, originalFetch = globalThis.fetch;
  try {
    memory.public.none("CREATE TABLE portal_setup_requests (id uuid primary key, product text, partner_id text, owner_wallet text, status text, delivered_at timestamptz, details jsonb, access_token_hash text)");
    memory.public.none("CREATE TABLE portal_sessions (token_hash text, wallet_address text, kind text, expires_at timestamptz)");
    memory.public.none("CREATE TABLE portal_used_proofs (nonce uuid primary key, used_at timestamptz default now())");
    const { createLoginMessage } = await vite.ssrLoadModule("/src/features/login/login-message.ts");
    const { cancelPartnershipHandler } = await vite.ssrLoadModule("/server/cancel-partnership.ts");
    const { createHash } = await import("node:crypto");
    const hash = value => createHash("sha256").update(value).digest("hex");
    const secret = "d".repeat(64), session = "e".repeat(64);
    const owner = privateKeyToAccount("0x" + "3".repeat(64)), other = privateKeyToAccount("0x" + "4".repeat(64));
    const ids = { spot: crypto.randomUUID(), perps: crypto.randomUUID() };
    process.env.SPOT_TELEGRAM_BOT_TOKEN = "123:test_token";
    process.env.SPOT_TELEGRAM_CHAT_ID = "123";
    let notifications = 0;
    globalThis.fetch = async () => { notifications++; return Response.json({ ok: true, result: { message_id: notifications } }); };
    for (const [product, id] of Object.entries(ids)) {
      await database.query("INSERT INTO portal_setup_requests VALUES ($1,$2,'samePartner',$3,$4,now(),$5,$6)", [id, product, owner.address, product === "spot" ? "pending" : "approved", { appName: "Example" }, hash(secret)]);
    }
    await database.query("ALTER TABLE portal_setup_requests ADD COLUMN affiliate_id text");
    await database.query("INSERT INTO portal_sessions VALUES ($1,$2,'wallet',$3)", [hash(session),owner.address,new Date(Date.now()+60000)]);
    async function cancel(product, id, signer, cookie = `portal_remove_${id}=${secret}`, proof, confirmationName = "Example") {
      const legacyTestIp = proof ? "cancel-legacy-test" : confirmationName === "example" ? "cancel-name-test" : "cancel-partnership-test";
      let status;
      await cancelPartnershipHandler({ method: "POST", headers: { host: "localhost:5173", origin: "http://localhost:5173", cookie, "content-type": "application/json" },
        socket: { remoteAddress: legacyTestIp }, body: { requestId: id, product, address: signer.address, proof, confirmationName } },
        { setHeader() {}, writeHead(code) { status = code; return this; }, end() {} }, database);
      return status;
    }
    assert.equal(await cancel("spot", ids.spot, owner, ""), 401);
    assert.equal(await cancel("spot", ids.spot, other), 403);
    assert.equal(await cancel("perps", ids.spot, owner), 403);
    assert.equal(await cancel("spot", ids.spot, owner, undefined, undefined, "example"), 403);
    assert.equal((await database.query("SELECT id FROM portal_setup_requests")).rows.length, 2);
    assert.equal(notifications, 0);
    assert.equal(await cancel("spot", ids.spot, owner), 200);
    assert.equal((await database.query("SELECT status FROM portal_setup_requests WHERE id = $1", [ids.spot])).rows[0].status, "cancelled");
    assert.equal((await database.query("SELECT status FROM portal_setup_requests WHERE id = $1", [ids.perps])).rows[0].status, "approved");
    assert.equal(await cancel("perps", ids.perps, owner, "portal_wallet_session=" + session), 200);
    assert.equal((await database.query("SELECT status FROM portal_setup_requests WHERE id = $1", [ids.perps])).rows[0].status, "cancelled");
    const legacyId = crypto.randomUUID();
    await database.query("INSERT INTO portal_setup_requests (id,product,partner_id,owner_wallet,status,delivered_at,details,access_token_hash) VALUES ($1,'spot','legacyPartner',$2,'approved',now(),$3,$4)", [legacyId, owner.address, { appName: "Legacy" }, hash(secret)]);
    const fields = { address: owner.address, origin: "http://localhost:5173", signedAt: new Date().toISOString(), nonce: crypto.randomUUID() };
    const proof = { ...fields, version: 1, signature: await owner.signMessage({ message: createLoginMessage(fields) }) };
    assert.equal(await cancel("spot", legacyId, owner, "", proof, "Legacy"), 200);
    assert.equal((await database.query("SELECT status FROM portal_setup_requests WHERE id = $1", [legacyId])).rows[0].status, "cancelled");
    assert.equal(notifications, 3);
  } finally {
    globalThis.fetch = originalFetch;
    if (token === undefined) delete process.env.SPOT_TELEGRAM_BOT_TOKEN; else process.env.SPOT_TELEGRAM_BOT_TOKEN = token;
    if (chat === undefined) delete process.env.SPOT_TELEGRAM_CHAT_ID; else process.env.SPOT_TELEGRAM_CHAT_ID = chat;
    await database.end(); await vite.close();
  }
});

test("session logout revokes both cookies only for same-origin requests", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  const memory = newDb();
  memory.public.none("CREATE TABLE portal_sessions (token_hash text, wallet_address text, kind text, expires_at timestamptz)");
  const { Pool } = memory.adapters.createPg();
  const database = new Pool();
  try {
    const { createHash } = await import("node:crypto");
    const { sessionLogoutHandler } = await vite.ssrLoadModule("/server/session-logout.ts");
    const tokens = ["a".repeat(64), "b".repeat(64)];
    for (const [index, kind] of ["wallet", "admin"].entries()) await database.query("INSERT INTO portal_sessions VALUES ($1,$2,$3,$4)", [createHash("sha256").update(tokens[index]).digest("hex"), "0x0000000000000000000000000000000000000001", kind, new Date(Date.now() + 60000)]);
    const request = { method: "POST", socket: {}, headers: { host: "localhost:5173", origin: "http://localhost:5173", cookie: `portal_wallet_session=${tokens[0]}; portal_admin_session=${tokens[1]}` } };
    const response = () => ({ headers: {}, setHeader(key, value) { this.headers[key] = value; }, getHeader(key) { return this.headers[key]; }, writeHead(status) { this.status = status; return this; }, end() {} });
    const denied = response(); await sessionLogoutHandler({ ...request, headers: { ...request.headers, origin: "https://other.example" } }, denied, database);
    assert.equal(denied.status, 403);
    assert.equal((await database.query("SELECT * FROM portal_sessions")).rows.length, 2);
    const ok = response(); await sessionLogoutHandler(request, ok, database);
    assert.equal(ok.status, 200);
    assert.equal((await database.query("SELECT * FROM portal_sessions")).rows.length, 0);
    assert.equal(ok.headers["Set-Cookie"].length, 2);
    assert.ok(ok.headers["Set-Cookie"].every(value => value.includes("Max-Age=0")));
  } finally { await database.end(); await vite.close(); }
});
