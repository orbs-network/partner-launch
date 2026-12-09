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

/** Spot API setup through the zero-fee local deposit; stops on the deposit step. */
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
  await expect(page.getByRole("heading", { name: "One-time deployment fee" })).toBeVisible();
}

async function createSpot(page, name) {
  await spotToDeposit(page, name);
  await page.getByRole("button", { name: "Pay fee", exact: true }).click();
  const create = page.getByRole("button", { name: "Create workspace", exact: true });
  await expect(create).toBeEnabled({ timeout: 30_000 });
  await create.click();
  await expect(page.getByRole("heading", { level: 1, name: "Workspace submitted" })).toBeVisible({ timeout: 20_000 });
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
  await page.getByRole("checkbox", { name: /agree/i }).click();
  await next(page).click();
  await page.getByRole("button", { name: "Deposit", exact: true }).click();
  const create = page.getByRole("button", { name: "Create workspace", exact: true });
  await expect(create).toBeEnabled({ timeout: 30_000 });
  await create.click();
  await expect(page.getByRole("heading", { level: 1, name: "Workspace submitted" })).toBeVisible({ timeout: 20_000 });
}

const workspaceLink = (page, name) => page.getByRole("list", { name: "Your workspaces" }).getByRole("link", { name: new RegExp(name) });

test("two wallets create isolated Spot and Perps workspaces; pending workspaces explain analytics", async ({ page, wallet, browser }) => {
  test.setTimeout(240_000);
  const shared = "Shared " + suffix(), perpsName = "Perps " + suffix();
  await page.route("https://order-sink-v2.orbs.network/status", route => route.fulfill({ json: { chains: [] } }));

  // Wallet A: Spot and Perps.
  await createSpot(page, shared);
  await expect(page.getByText("Follow its status in My workspaces.")).toBeVisible();
  await createPerps(page, perpsName);
  await page.goto("/workspaces");
  await expect(workspaceLink(page, shared)).toBeVisible();
  await expect(workspaceLink(page, perpsName)).toBeVisible();

  // A Perps Dex ID is unpublished until the team registers it: no analytics request, and say when data starts.
  const analyticsRequests = [];
  page.on("request", request => { if (request.url().includes("/api/perps-affiliate-analytics") || request.url().includes("/api/perps-trader-metrics")) analyticsRequests.push(request.url()); });
  await workspaceLink(page, perpsName).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(perpsName);
  await expect(page).toHaveURL(/product=perps/);
  const perpsUrl = page.url();
  await page.getByRole("button", { name: "Analytics", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Analytics start once your Dex ID is approved." })).toBeVisible();
  expect(analyticsRequests).toEqual([]);

  await page.goto("/workspaces");
  await workspaceLink(page, shared).click();
  await page.getByRole("button", { name: "Analytics", exact: true }).click();
  await expect(page.getByText(/Order history appears after the Orbs team approves your workspace/)).toBeVisible();

  // Launching a product this wallet already has opens that workspace and says why.
  await page.goto("/");
  await page.getByRole("button", { name: "Launch spot" }).click();
  await expect(page.getByText("This wallet already has a Spot workspace.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(shared);
  await expect(page).toHaveURL(/product=spot/);

  // Wallet B pays for its own Dex ID, then recovers that fee after losing its draft.
  const contextB = await browser.newContext({ baseURL: process.env.QA_URL, serviceWorkers: "block", reducedMotion: "reduce" });
  try {
    const pageB = await contextB.newPage();
    const auditB = await auditContext(contextB, pageB);
    const walletB = await installWallet(contextB);
    await pageB.route("https://order-sink-v2.orbs.network/status", route => route.fulfill({ json: { chains: [] } }));
    // Simulate an ID claimed just after availability was checked. Payment status
    // sees the real first workspace, and the next lookup supplies a free ID.
    auditB.expectedStatuses.set("/api/spot-payment", [409]);
    await pageB.route("**/api/spot-app-id-status?**", async route => {
      const response = await route.fetch();
      const { appId } = await response.json();
      await route.fulfill({ json: { appId, availableId: appId, exists: false } });
    }, { times: 1 });
    await spotToDeposit(pageB, shared);
    await expect(pageB.getByText(/This app name is already in use/)).toHaveCount(0);
    await expect(pageB.getByRole("button", { name: "Recover previous fee" })).toHaveCount(0);
    const description = pageB.getByText(/Your workspace includes a one-time deployment fee/);
    const card = pageB.getByRole("region", { name: "Deployment fee", exact: true });
    for (const width of [1440, 390]) {
      await pageB.setViewportSize({ width, height: 900 });
      const introBox = await description.boundingBox(), cardBox = await card.boundingBox();
      expect(cardBox.y - (introBox.y + introBox.height)).toBeGreaterThanOrEqual(30);
      expect(await pageB.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await pageB.setViewportSize({ width: 1440, height: 900 });
    await pageB.getByRole("button", { name: "Pay fee", exact: true }).click();
    const create = pageB.getByRole("button", { name: "Create workspace", exact: true });
    await expect(create).toBeEnabled({ timeout: 30_000 });
    expect(walletB.transactions).toHaveLength(1);
    expect(walletB.signatures).toEqual([]);
    // Simulate a fresh browser for the same wallet after losing the private draft.
    await pageB.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await spotToDeposit(pageB, shared);
    await pageB.getByRole("button", { name: "Pay fee", exact: true }).click();
    await expect(pageB.getByText(/Your fee payment was recovered/)).toBeVisible();
    expect(walletB.signatures).toEqual(["personal_sign"]);
    expect(await pageB.evaluate(() => localStorage.getItem("perpetual-hub-partner-login"))).toBeNull();
    await next(pageB).click();
    await pageB.getByRole("checkbox", { name: /agree/i }).click();
    await next(pageB).click();
    await expect(create).toBeEnabled();
    await pageB.reload();
    await expect(create).toBeEnabled();
    expect(walletB.signatures).toEqual(["personal_sign"]);
    await create.click();
    await expect(pageB.getByRole("heading", { level: 1, name: "Workspace submitted" })).toBeVisible({ timeout: 20_000 });
    expect(walletB.signatures).toEqual(["personal_sign", "personal_sign"]);

    await pageB.goto("/workspaces");
    await expect(workspaceLink(pageB, shared)).toHaveCount(1);
    await expect(workspaceLink(pageB, perpsName)).toHaveCount(0);
    // Another wallet's link falls back to this wallet's own list and never shows the other workspace.
    await pageB.goto(perpsUrl);
    await expect(pageB).toHaveURL(/\/workspaces$/);
    await expect(workspaceLink(pageB, shared)).toHaveCount(1);
    await expect(pageB.getByText(perpsName)).toHaveCount(0);
    expect(walletB.transactions.map(t => t.kind)).toEqual(["spot"]);
    expect(auditB.errors).toEqual([]);

    const db = new Client({ connectionString: process.env.PORTAL_DATABASE_URL });
    await db.connect();
    try {
      const { rows } = await db.query("SELECT owner_wallet, partner_id FROM workspaces WHERE product='spot' AND details->>'appName'=$1 ORDER BY created_at", [shared]);
      expect(rows.map(row => row.owner_wallet)).toEqual([wallet.address.toLowerCase(), walletB.address.toLowerCase()]);
      expect(new Set(rows.map(row => row.partner_id)).size).toBe(2);
    } finally { await db.end(); }
  } finally { await contextB.close(); }
  expect(wallet.transactions.map(t => t.kind)).toEqual(["spot", "perps"]);
});

test("phones keep the DEX name readable and can create the other product from the workspace menu", async ({ page, wallet }) => {
  test.setTimeout(150_000);
  const name = "Readable " + suffix();
  await createPerps(page, name);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/workspaces");
  await workspaceLink(page, name).click();
  const title = page.getByRole("heading", { level: 1 }).getByText(name, { exact: true });
  await expect(title).toBeVisible();
  expect(await title.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Switch workspace" }).click();
  await page.getByRole("menuitem", { name: "Create workspace" }).click();
  await expect(page.getByRole("button", { name: "Launch spot" })).toBeVisible();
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
  await expect(page.getByRole("heading", { name: "Review your workspace" })).toBeVisible();
  await expect(page.getByText("Platform fee", { exact: true })).toBeVisible();
  expect(wallet.transactions).toHaveLength(0);
});

test("network failures show plain-language errors instead of raw browser text", async ({ page, wallet }) => {
  await page.route("**/api/wallet-requests?**", route => route.abort("aborted"));
  await page.goto("/workspaces");
  await connect(page);
  await expect(page.getByRole("alert").filter({ hasText: "We couldn’t connect just now. Check your connection and try again." })).toBeVisible();
  await expect(page.getByText(/failed to fetch|load failed|networkerror/i)).toHaveCount(0);
  expect(wallet.transactions).toHaveLength(0);
});
