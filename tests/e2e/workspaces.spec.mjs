import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { test, expect, next, connect, auditContext } from "./browser.mjs";
import { installWallet } from "./wallet.mjs";

const suffix = () => [...randomBytes(6)].map(b => String.fromCharCode(97 + b % 26)).join("");

async function continueWithWallet(page) {
  const connectButton = page.getByRole("main").getByRole("button", { name: /^Connect wallet(?: & continue)?$/i });
  if (await connectButton.count()) await connect(page);
  else await next(page).click();
}

/** Spot API setup through the simulated 0.1 USDC deposit; stops on the deposit step. */
async function spotToDeposit(page, name) {
  await page.goto("/");
  await page.getByRole("button", { name: "Launch spot" }).click();
  await page.getByText("Add Spot to my DEX with API", { exact: true }).click();
  await next(page).click();
  await expect(page.getByRole("heading", { name: "Name your DEX" })).toBeVisible();
  await page.getByRole("textbox").first().fill(name);
  await next(page).click();
  await expect(page.getByRole("heading", { name: "Set your platform fee" })).toBeVisible();
  await continueWithWallet(page);
  await next(page).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/prompt/i);
  await next(page).click();
  await page.getByRole("checkbox", { name: /agree/i }).click();
  await next(page).click();
  await expect(page.getByRole("heading", { name: "Submit your setup" })).toBeVisible();
}

async function createSpot(page, name) {
  await spotToDeposit(page, name);
  await page.getByRole("button", { name: "Submit fee", exact: true }).click();
  const create = page.getByRole("button", { name: "Submit setup", exact: true });
  await expect(create).toBeEnabled({ timeout: 30_000 });
  await create.click();
  await expect(page.getByRole("heading", { level: 1, name: "Setup submitted" })).toBeVisible({ timeout: 20_000 });
}

async function createPerps(page, name) {
  await page.goto("/");
  await page.getByRole("button", { name: "Launch perpetuals" }).click();
  await page.getByText("Integrate the trading API", { exact: true }).click();
  await continueWithWallet(page);
  await expect(page.getByRole("heading", { name: "Name your DEX" })).toBeVisible();
  await page.getByRole("textbox").first().fill(name);
  await next(page).click();
  await page.getByRole("radio", { name: /Arbitrum/ }).press("Space");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Set your platform fee" })).toBeVisible();
  await next(page).click();
  await expect(page.getByRole("heading", { name: "Your API integration prompt" })).toBeVisible();
  await next(page).click();
  await page.getByRole("checkbox", { name: /agree/i }).click();
  await next(page).click();
  await page.getByRole("button", { name: "Deposit", exact: true }).click();
  const create = page.getByRole("button", { name: "Submit setup", exact: true });
  await expect(create).toBeEnabled({ timeout: 30_000 });
  await create.click();
  await expect(page.getByRole("heading", { level: 1, name: "Setup submitted" })).toBeVisible({ timeout: 20_000 });
}

const workspaceLink = (page, name) => page.getByRole("list", { name: "Your setups" }).getByRole("link", { name: new RegExp(name) });

test("two wallets create isolated Spot and Perps setups; pending setups explain analytics", async ({ page, wallet, browser }) => {
  test.setTimeout(240_000);
  const shared = "Shared " + suffix(), perpsName = "Perps " + suffix();
  await page.route("https://order-sink-v2.orbs.network/status", route => route.fulfill({ json: { chains: [] } }));

  // Wallet A: Spot and Perps.
  await createSpot(page, shared);
  await expect(page.getByText("Follow its status in My setups.")).toBeVisible();
  await createPerps(page, perpsName);
  await page.goto("/setups");
  await expect(workspaceLink(page, shared)).toBeVisible();
  await expect(workspaceLink(page, perpsName)).toBeVisible();

  // A Perps Dex ID is unpublished until the team registers it: no analytics request, and say when data starts.
  const analyticsRequests = [];
  page.on("request", request => { if (request.url().includes("/api/perps-affiliate-analytics") || request.url().includes("/api/perps-trader-metrics")) analyticsRequests.push(request.url()); });
  await workspaceLink(page, perpsName).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(perpsName);
  await expect(page).toHaveURL(url => url.pathname === "/setups" && url.searchParams.get("product") === "perps");
  const perpsUrl = page.url();
  await page.getByRole("button", { name: "Analytics", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Analytics start once your Dex ID is approved." })).toBeVisible();
  expect(analyticsRequests).toEqual([]);

  await page.goto("/setups");
  await workspaceLink(page, shared).click();
  await page.getByRole("button", { name: "Analytics", exact: true }).click();
  await expect(page.getByText(/Order history appears after the Orbs team approves your setup/)).toBeVisible();

  // Launching a product this wallet already has opens that workspace and says why.
  await page.goto("/");
  await page.getByRole("button", { name: "Launch spot" }).click();
  await expect(page.getByText("This wallet already has a Spot setup.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(shared);
  await expect(page).toHaveURL(url => url.pathname === "/setups" && url.searchParams.get("product") === "spot");

  // Wallet B pays for its own Dex ID, then recovers that fee after losing its draft.
  const contextB = await browser.newContext({ baseURL: process.env.QA_URL, serviceWorkers: "block", reducedMotion: "reduce" });
  try {
    const pageB = await contextB.newPage();
    const auditB = await auditContext(contextB, pageB);
    const walletB = await installWallet(contextB);
    await pageB.route("https://order-sink-v2.orbs.network/status", route => route.fulfill({ json: { chains: [] } }));
    // Simulate an ID claimed after the initial availability check. The recovered
    // transfer remains usable with the available suffix after losing the draft.
    await pageB.route("**/api/spot-app-id-status?**", async route => {
      const response = await route.fetch();
      const { appId } = await response.json();
      await route.fulfill({ json: { appId, availableId: appId, exists: false } });
    }, { times: 1 });
    await spotToDeposit(pageB, shared);
    await expect(pageB.getByText(/This app name is already in use/)).toHaveCount(0);
    await expect(pageB.getByRole("button", { name: "Recover previous fee" })).toHaveCount(0);
    const card = pageB.getByRole("region", { name: "1. Submit deployment fee", exact: true });
    const createCard = pageB.getByRole("region", { name: "2. Submit setup", exact: true });
    for (const width of [1440, 390]) {
      await pageB.setViewportSize({ width, height: 900 });
      const feeBox = await card.boundingBox(), createBox = await createCard.boundingBox();
      expect(createBox.y).toBeGreaterThan(feeBox.y + feeBox.height);
      expect(createBox.width).toEqual(feeBox.width);
      expect(await pageB.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await pageB.setViewportSize({ width: 1440, height: 900 });
    await pageB.getByRole("button", { name: "Submit fee", exact: true }).click();
    const create = pageB.getByRole("button", { name: "Submit setup", exact: true });
    await expect(create).toBeEnabled({ timeout: 30_000 });
    expect(walletB.transactions).toHaveLength(1);
    expect(walletB.signatures).toEqual([]);
    // Simulate a fresh browser for the same wallet after losing the private draft.
    await pageB.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await spotToDeposit(pageB, shared);
    await expect(create).toBeEnabled();
    expect(walletB.signatures).toEqual([]);
    expect(await pageB.evaluate(() => localStorage.getItem("perpetual-hub-partner-login"))).toBeNull();
    await pageB.evaluate(hash => {
      for (const key of Object.keys(localStorage)) if (key.startsWith("partner-portal-spot-transfer:")) localStorage.removeItem(key);
      history.replaceState(history.state, "", location.pathname + location.search + "#spot-payment=" + hash);
    }, walletB.transactions[0].hash);
    await pageB.reload();
    await expect(create).toBeEnabled();
    await create.click();
    await expect(pageB.getByRole("heading", { level: 1, name: "Setup submitted" })).toBeVisible({ timeout: 20_000 });
    expect(walletB.signatures).toEqual(["personal_sign"]);

    await pageB.goto("/setups");
    await expect(workspaceLink(pageB, shared)).toHaveCount(1);
    await expect(workspaceLink(pageB, perpsName)).toHaveCount(0);
    // Another wallet's link falls back to this wallet's own list and never shows the other workspace.
    await pageB.goto(perpsUrl);
    await expect(pageB).toHaveURL(/\/setups$/);
    await expect(workspaceLink(pageB, shared)).toHaveCount(1);
    await expect(pageB.getByText(perpsName)).toHaveCount(0);
    expect(walletB.transactions.map(t => t.kind)).toEqual(["spot"]);
    expect(auditB.errors).toEqual([]);

    const db = new Client({ connectionString: process.env.PORTAL_DATABASE_URL });
    await db.connect();
    try {
      const { rows } = await db.query("SELECT id, owner_wallet, partner_id FROM workspaces WHERE product='spot' AND details->>'appName'=$1 ORDER BY created_at", [shared]);
      expect(rows.map(row => row.owner_wallet)).toEqual([wallet.address.toLowerCase(), walletB.address.toLowerCase()]);
      expect(new Set(rows.map(row => row.partner_id)).size).toBe(2);
      const edit = { appName: "Pending private name", contact: "private@example.test" };
      await db.query("UPDATE workspaces SET details=jsonb_set(details,'{pendingEdit}',$2::jsonb) WHERE id=$1", [rows[0].id, JSON.stringify(edit)]);
      const listing = await page.request.get("/api/wallet-requests?wallet=" + wallet.address);
      expect(await listing.text()).not.toContain("Pending private name");
      const origin = process.env.QA_URL;
      const headers = { Origin: origin };
      const proof = await wallet.loginProof(origin);
      const body = { address: wallet.address, proof, requestId: rows[0].id };
      const ownerRead = await page.request.post("/api/workspace-recovery", { headers, data: body });
      expect(ownerRead.status()).toBe(200);
      expect((await ownerRead.json()).edit).toEqual({ appName: edit.appName });
      const otherRead = await page.request.post("/api/workspace-recovery", { headers, data: { ...body, requestId: rows[1].id } });
      expect(otherRead.status()).toBe(404);
      const cancel = () => page.request.post("/api/cancel-partnership", { headers, data: { ...body, product: "spot", confirmationName: shared } });
      expect(await (await cancel()).json()).toMatchObject({ delivered: true });
      expect(await (await cancel()).json()).toEqual({ cancelled: true });
    } finally { await db.end(); }
  } finally { await contextB.close(); }
  expect(wallet.transactions.map(t => t.kind)).toEqual(["spot", "perps"]);
});

test("phones keep the DEX name readable and can create the other product from the setup menu", async ({ page, wallet }) => {
  test.setTimeout(150_000);
  const name = "Readable " + suffix();
  await createPerps(page, name);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/setups");
  await workspaceLink(page, name).click();
  const title = page.getByRole("heading", { level: 1 }).getByText(name, { exact: true });
  await expect(title).toBeVisible();
  expect(await title.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Switch setup" }).click();
  await page.getByRole("menuitem", { name: "Create a Spot DEX" }).click();
  await expect(page.getByRole("heading", { name: "How would you like to add spot trading?" })).toBeVisible();
  expect(wallet.transactions.map(t => t.kind)).toEqual(["perps"]);
});

test("DEX URLs with a second scheme are rejected before they become a website origin", async ({ page, wallet }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Launch perpetuals" }).click();
  await page.getByText("Use a ready-made UI", { exact: true }).click();
  await continueWithWallet(page);
  await page.getByRole("textbox").first().fill("Url check " + suffix());
  await next(page).click();
  await page.getByRole("radio", { name: /Arbitrum/ }).press("Space");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await next(page).click();
  const url = page.getByRole("textbox", { name: /DEX URL/ });
  for (const value of ["https://https://dex.example.test", "https://dex.example.testhttps://dex.example.test/trade"]) {
    await url.fill(value);
    await next(page).click();
    await expect(url).toHaveAttribute("aria-invalid", "true");
  }
  await url.fill("https://dex.example.test/trade?next=https://other.example.test");
  await next(page).click();
  await expect(page.getByRole("heading", { name: "Review your setup" })).toBeVisible();
  await expect(page.getByText("Platform fee", { exact: true })).toBeVisible();
  expect(wallet.transactions).toHaveLength(0);
});

test("network failures show plain-language errors instead of raw browser text", async ({ page, wallet }) => {
  await page.route("**/api/wallet-requests?**", route => route.abort("aborted"));
  await page.goto("/setups");
  await connect(page);
  await expect(page.getByRole("alert").filter({ hasText: "We couldn’t connect just now. Check your connection and try again." })).toBeVisible();
  await expect(page.getByText(/failed to fetch|load failed|networkerror/i)).toHaveCount(0);
  expect(wallet.transactions).toHaveLength(0);
});
