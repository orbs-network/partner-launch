import { randomBytes, randomUUID } from "node:crypto";
import { Client } from "pg";
import { importJWK, SignJWT } from "jose";
import { test, expect } from "./browser.mjs";
import { installWallet } from "./wallet.mjs";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

async function expectAdminTable(page, name) {
  const table = page.getByRole("table", { name, exact: true });
  await expect(table).toHaveAttribute("data-slot", "table");
  await expect(table.getByRole("cell").first()).toBeVisible();
  const fontSizes = await table.locator("th, td, a, span, time").evaluateAll(elements =>
    [...new Set(elements.map(element => getComputedStyle(element).fontSize))]);
  expect(fontSizes).toEqual(["14px"]);
}

test("admin verifies the identity provider, searches, opens a record, and signs out", async ({ page, context, request, audit }) => {
  const headers = { Origin: process.env.QA_URL };
  const signer = await installWallet(context, process.env.QA_CREDIT_KEY);
  expect((await request.post("/api/admin-requests", { headers, data: { action: "list", search: "", page: 0 } })).status()).toBe(401);
  const id = randomUUID(), name = "Admin fixture " + id.slice(0, 8);
  const db = new Client({ connectionString: process.env.PORTAL_DATABASE_URL });
  await db.connect();
  await db.query("INSERT INTO workspaces (id, product, access_token_hash, details, owner_wallet, partner_id, delivered_at) VALUES ($1,'spot',$2,$3,$4,$5,now())",
    [id, "a".repeat(64), { appName: name }, "0x" + "2".repeat(40), "qa" + id.slice(0, 8)]);
  const payer = "0x" + randomBytes(20).toString("hex");
  const spotHash = "0x" + randomBytes(32).toString("hex");
  const perpsHash = "0x" + randomBytes(32).toString("hex");
  await db.query(`INSERT INTO spot_deposits (id,partner_id,owner_wallet,recipient,chain_id,token_address,
    amount_raw,first_block,tx_hash,log_index,verified_at) VALUES ($1,$2,$3,$4,42161,$5,100000,0,$6,0,now())`,
    [randomUUID(), "qa" + id.slice(0, 8), payer, "0x" + "3".repeat(40), process.env.QA_TOKEN, spotHash]);
  await db.query(`INSERT INTO perps_deposits (owner_wallet,chain_id,transaction_hash,transaction_details)
    VALUES ($1,42161,$2,$3)`, [payer, perpsHash, { amountRaw: "100000", decimals: 6 }]);
  await db.end();
  let domain = "example.test";
  const key = await importJWK(JSON.parse(process.env.QA_GOOGLE_PRIVATE), "RS256");
  await page.exposeFunction("localIdentity", ({ client_id, nonce }) =>
    new SignJWT({ email: "qa@" + domain, hd: domain, email_verified: true, nonce })
      .setProtectedHeader({ alg: "RS256", kid: "local" }).setSubject("synthetic-test-user")
      .setIssuer("https://accounts.google.com").setAudience(client_id).setIssuedAt().setExpirationTime("5m").sign(key));
  await context.route("https://accounts.google.com/gsi/client", route => route.fulfill({ contentType: "application/javascript", body: `
    let config;
    window.google = { accounts: { id: {
      initialize(options) { config = options; },
      renderButton(parent) {
        const button = document.createElement("button");
        button.textContent = "Continue with test Google account";
        button.onclick = async () => config.callback({ credential: await window.localIdentity({ client_id: config.client_id, nonce: config.nonce }) });
        parent.replaceChildren(button);
      }
    } } };
  ` }));
  const portal = await context.newPage();
  const publicAdminCalls = [];
  portal.on("request", req => {
    if (new URL(req.url()).pathname === "/api/admin-requests") publicAdminCalls.push(req.method());
  });
  const adminLink = portal.getByRole("link", { name: "Admin", exact: true });
  await portal.goto("/");
  await expect(portal.getByRole("button", { name: "Launch spot" })).toBeVisible();
  await expect(adminLink).toBeHidden();
  await page.goto("/admin");
  const signIn = page.getByRole("button", { name: "Continue with test Google account" });
  audit.set("/api/admin-requests", [403]);
  await signIn.click();
  await expect(page.getByText("Sign in with your Orbs Google Workspace account.", { exact: true }).last()).toBeVisible();
  domain = "orbs.com";
  await signIn.click();
  await expect(page.getByRole("heading", { name: "All setups" })).toBeVisible();
  const sessionCookie = (await context.cookies()).find(cookie => cookie.name === "portal_google_admin");
  expect(sessionCookie.httpOnly).toBe(true);
  expect(sessionCookie.expires - Date.now() / 1000).toBeGreaterThan(7 * 86400 - 120);
  expect(sessionCookie.expires - Date.now() / 1000).toBeLessThanOrEqual(7 * 86400 + 2);
  await expect(adminLink).toBeVisible();
  await portal.reload();
  await expect(adminLink).toBeVisible();
  await page.getByRole("link", { name: "Orbs home" }).click();
  await page.getByRole("link", { name: "Admin", exact: true }).click();
  await page.getByRole("searchbox").fill(name);
  await page.getByRole("button", { name: "Search workspaces" }).click();
  await expectAdminTable(page, "All setups");
  const refreshed = action => page.waitForResponse(response => response.url().endsWith("/api/admin-requests")
    && response.request().postDataJSON()?.action === action && response.ok());
  const setupRefresh = Promise.all([refreshed("list"), refreshed("totals")]);
  await page.getByRole("button", { name: "Refresh all setups" }).click();
  expect((await setupRefresh)[0].request().postDataJSON().search).toBe(name);
  await page.getByRole("link", { name, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(id));
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve workspace" })).toHaveCount(0);
  await expect(page.getByText("qa@orbs.com", { exact: true }).filter({ visible: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("searchbox")).toHaveValue(name);
  const nav = page.getByRole("navigation", { name: "Admin navigation" });
  await expect(nav.getByRole("link", { name: "Analytics" })).toHaveAttribute("href", "https://ops-spot.vercel.app/partner-portal");
  await expect(nav.getByRole("link", { name: "Setups" })).toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: "Deposits" }).click();
  await expect(page).toHaveURL(/\/admin\/deposits$/);
  await expect(nav.getByRole("link", { name: "Deposits" })).toHaveAttribute("aria-current", "page");
  await page.goto("/deposits");
  await expect(page.getByRole("heading", { name: "All deposits" })).toBeVisible();
  await expectAdminTable(page, "All deposits");
  for (const [hash, label] of [[spotHash, "Spot fee"], [perpsHash, "Perps deposit"]]) {
    const row = page.getByRole("row").filter({ hasText: hash });
    await expect(row).toContainText(label);
    await expect(row).toContainText("0.1 USDC");
    await expect(row.getByRole("link", { name: hash })).toHaveAttribute("href", "https://arbiscan.io/tx/" + hash);
  }
  const search = page.getByRole("searchbox");
  const partialHash = spotHash.slice(-16).toUpperCase();
  await search.fill(partialHash);
  await search.press("Enter");
  await expect(page.getByRole("link", { name: spotHash })).toBeVisible();
  await expect(page.getByRole("link", { name: perpsHash })).toHaveCount(0);
  const depositRefresh = refreshed("deposits");
  await page.getByRole("button", { name: "Refresh all deposits" }).click();
  expect((await depositRefresh).request().postDataJSON()).toMatchObject({ page: 0, search: partialHash });
  await search.fill("%");
  await page.getByRole("button", { name: "Search deposits" }).click();
  await expect(page.getByText("No deposits or fees match this search.")).toBeVisible();
  await search.fill("");
  await expect(page.getByRole("link", { name: perpsHash })).toBeVisible();
  const add = page.getByRole("button", { name: "Add", exact: true });
  await add.click();
  const dialog = page.getByRole("dialog", { name: "Add payment credits" });
  if (page.viewportSize().width >= 768) expect((await dialog.boundingBox()).width).toBeGreaterThanOrEqual(620);
  for (const fieldset of await dialog.locator("fieldset").all()) await expect(fieldset).toHaveCSS("border-top-width", "0px");
  const wallets = [randomBytes(20), randomBytes(20)].map(bytes => "0x" + bytes.toString("hex"));
  const products = dialog.getByRole("group", { name: "Product", exact: true });
  await expect(products.getByRole("radio").first()).toHaveAccessibleName("Spot");
  await expect(products.getByRole("radio", { name: "Perps", exact: true })).toBeChecked();
  await products.getByRole("radio", { name: "Spot", exact: true }).check();
  await dialog.getByLabel("Wallet address 1", { exact: true }).fill(wallets[0]);
  await dialog.getByRole("button", { name: "Add address" }).click();
  await dialog.getByLabel("Wallet address 2", { exact: true }).fill(wallets[0]);
  await dialog.getByRole("button", { name: "Connect wallet" }).click();
  await page.getByRole("button", { name: /QA Wallet/ }).first().click();
  await dialog.getByRole("button", { name: "Grant credits" }).click();
  await expect(dialog.getByText("This wallet is already in the list.")).toBeVisible();
  await dialog.getByLabel("Wallet address 2", { exact: true }).fill(wallets[1]);
  signer.reject("personal_sign");
  await dialog.getByRole("button", { name: "Grant credits" }).click();
  await expect(dialog.getByRole("alert")).toContainText("cancelled");
  const posted = page.waitForRequest(req => req.url().endsWith("/api/admin-requests") && req.postDataJSON()?.action === "grantCredits");
  await dialog.getByRole("button", { name: "Grant credits" }).click();
  await expect(dialog).toBeHidden();
  const signed = (await posted).postDataJSON();
  const grant = data => page.request.post("/api/admin-requests", { headers, data });
  for (const wallet of wallets) {
    const row = page.getByRole("row").filter({ hasText: wallet });
    await expect(row).toContainText("Spot credit");
    await expect(row).toContainText("Available");
    await expect(row).toContainText("Granted by qa@orbs.com");
  }
  expect((await grant({ ...signed, signature: undefined })).status()).toBe(403);
  expect((await grant({ ...signed, product: "perps" })).status()).toBe(403);
  expect((await grant({ ...signed, addresses: [payer] })).status()).toBe(403);
  expect((await grant({ ...signed, issuedAt: Date.now() - 600_000 })).status()).toBe(403);
  expect((await grant(signed)).status()).toBe(409);
  const ledger = new Client({ connectionString: process.env.PORTAL_DATABASE_URL });
  await ledger.connect();
  try {
    const { rows } = await ledger.query(`SELECT owner_wallet, credit_signer, credit_signed_message, credit_signature, tx_hash
      FROM spot_deposits WHERE credit_grant_id=$1 ORDER BY owner_wallet`, [signed.nonce]);
    expect(rows.map(row => row.owner_wallet)).toEqual([...wallets].sort());
    expect(rows.every(row => row.credit_signer === signer.address.toLowerCase() && row.credit_signature === signed.signature && row.tx_hash === null)).toBe(true);
    const other = privateKeyToAccount(generatePrivateKey());
    expect((await grant({ ...signed, signature: await other.signMessage({ message: rows[0].credit_signed_message }) })).status()).toBe(403);
    await add.click();
    await dialog.getByLabel("Wallet address 1", { exact: true }).fill(wallets[0]);
    await dialog.getByRole("button", { name: "Grant credits" }).click();
    await expect(dialog).toBeHidden();
    const perps = await ledger.query("SELECT transaction_hash, credit_signer, credit_signature FROM perps_deposits WHERE owner_wallet=$1 AND credit_grant_id IS NOT NULL", [wallets[0]]);
    expect(perps.rows).toEqual([{ transaction_hash: null, credit_signer: signer.address.toLowerCase(), credit_signature: expect.stringMatching(/^0x[0-9a-f]{130}$/i) }]);
  } finally { await ledger.end(); }
  await page.reload();
  await expect(page.getByRole("row").filter({ hasText: wallets[0] })).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(signIn).toBeVisible();
  await expect(adminLink).toBeHidden();
  expect(publicAdminCalls).toEqual([]);
  expect((await page.request.post("/api/admin-requests", { headers, data: { action: "grantCredits", product: "perps", addresses: wallets } })).status()).toBe(401);
  expect((await page.request.post("/api/admin-requests", { headers, data: { action: "deposits", page: 0 } })).status()).toBe(401);
  expect((await page.request.post("/api/admin-requests", { headers, data: { action: "list", search: "", page: 0 } })).status()).toBe(401);
});
