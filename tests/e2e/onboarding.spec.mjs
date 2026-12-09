import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { checkWorkspace } from "./workspace.mjs";
import { test, expect, next, connect } from "./browser.mjs";

function dexName(product) {
  return product + " " + [...randomBytes(8)].map(b => String.fromCharCode(97 + b % 26)).join("");
}
async function details(page, name, product, readyMade) {
  await page.goto("/");
  await page.getByRole("button", { name: product === "Spot" ? "Launch spot" : "Launch perpetuals" }).click();
  await expect(page.getByText(/0 USDC/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Share workspace", exact: true })).toHaveCount(0);
  await page.getByText(readyMade ? "Use a ready-made UI" : product === "Spot" ? "Add Spot to my DEX with API" : "Integrate the trading API", { exact: true }).click();
  if (product === "Perps") await connect(page);
  else await next(page).click();
  await expect(page.getByRole("heading", { name: "Name your DEX" })).toBeVisible();
  const field = page.getByRole("textbox").first();
  await field.fill("/invalid");
  await next(page).click();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  const contact = page.getByRole("textbox", { name: /contact/i });
  if (product === "Spot") {
    // Moving to another field immediately after a failed submit must keep focus there.
    const retainedFocus = await contact.evaluate(async input => {
      input.form.requestSubmit();
      await Promise.resolve();
      input.focus();
      await new Promise(resolve => requestAnimationFrame(resolve));
      return document.activeElement === input;
    });
    expect(retainedFocus).toBe(true);
  }
  await field.fill(name);
  await contact.fill("not a contact");
  await expect(contact).toHaveValue("not a contact");
  await next(page).click();
  await expect(contact).toHaveAttribute("aria-invalid", "true");
  await contact.fill("qa@example.test");
  await next(page).click();
  if (product === "Perps") {
    await page.getByRole("radio", { name: /Arbitrum/ }).press("Space");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
  }
  await expect(page.getByRole("heading", { name: "Set your platform fee" })).toBeVisible();
  if (product === "Spot") await connect(page);
  await page.getByRole("slider").focus();
  await page.keyboard.press("End");
  await expect(page.getByRole("textbox", { name: /Platform fee/ })).toHaveValue(product === "Spot" ? "1" : "0.100");
  await page.keyboard.press("Home");
  await next(page).click();
  if (product === "Spot" || readyMade) {
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/prompt|build/i);
    await next(page).click();
  }
  await page.getByRole("checkbox", { name: /agree/i }).click();
  await next(page).click();
}

for (const [product, readyMade] of [["Spot", false], ["Perps", false], ["Spot", true], ["Perps", true]]) {
  test(product + (readyMade ? " ready-made UI" : " API") + " deposits zero, restores the deposit and creates one workspace", async ({ page, wallet, audit }) => {
    const name = dexName(product);
    if (readyMade && product === "Perps") {
      const code = "SP-" + randomBytes(12).toString("hex").toUpperCase();
      await writeFile(join(process.env.QA_REGISTRY_DIR, wallet.address.toLowerCase() + ".json"), JSON.stringify({ createdCode: { code }, referredUsers: [] }));
    }
    let failLookup = product === "Spot" && readyMade;
    if (failLookup) {
      audit.set("/api/spot-payment", [503]);
      await page.route("**/api/spot-payment", route => failLookup && route.request().postDataJSON().action === "status"
        ? route.fulfill({ status: 503, json: { error: "Payment lookup unavailable" } })
        : route.continue());
    }
    await details(page, name, product, readyMade);
    const create = page.getByRole("button", { name: "Create workspace", exact: true });
    await expect(create).toBeDisabled();
    if (product === "Spot") await expect(page.getByText(/Your workspace includes/)).toContainText("0 USDC");
    const deposit = page.getByRole("button", { name: product === "Spot" ? "Pay fee" : "Deposit", exact: true });
    if (failLookup) {
      await expect(page.getByText(/Select Pay fee to check again/)).toBeVisible();
      failLookup = false;
      await deposit.click();
      await expect(page.getByText(/Select Pay fee to check again/)).toHaveCount(0);
      expect(wallet.transactions).toHaveLength(0);
    }
    if (product === "Spot") await expect(create).toHaveAccessibleDescription("Pay the deployment fee to continue");
    if (readyMade) await page.evaluate(() => window.selectTestChain("0x1"));
    if (!readyMade) {
      wallet.reject("eth_sendTransaction");
      await deposit.click();
      await expect(page.getByText(product === "Spot" ? /payment cancelled/i : /cancelled the wallet request/i).first()).toBeVisible();
      expect(wallet.transactions).toHaveLength(0);
      await expect(create).toBeDisabled();
    }
    await deposit.click();
    await expect(create).toBeEnabled({ timeout: 30_000 });
    if (product === "Spot") await expect(create).toHaveAccessibleDescription("Deployment fee paid.");
    expect(wallet.transactions.map(t => t.kind)).toEqual([product.toLowerCase()]);
    await page.reload();
    await expect(create).toBeEnabled({ timeout: 20_000 });
    if (product === "Spot") await expect(page.getByText("Deployment fee paid.", { exact: true })).toBeVisible();
    const progress = page.getByRole("dialog", { name: "Create workspace", exact: true });
    if (!readyMade || product === "Spot") {
      const method = product === "Perps" ? "eth_signTypedData_v4" : "personal_sign";
      wallet.reject(method);
      const release = product === "Spot" ? wallet.hold(method) : undefined;
      try {
        await create.click();
        if (release) {
          await expect(progress.getByText("Sign with the wallet that paid the fee", { exact: true })).toBeVisible();
          await expect(progress).toContainText(wallet.address.slice(-4));
          await progress.getByRole("button", { name: "Close progress" }).click();
          await page.getByRole("button", { name: "View workspace progress" }).click();
          await expect(progress.getByText("Awaiting signature", { exact: true })).toBeVisible();
        }
      } finally { release?.(); }
      await expect(page.getByText(/wallet request cancelled|cancelled the wallet request/i).first()).toBeVisible();
      await expect(progress).toBeHidden();
      await expect(create).toBeEnabled();
    }
    if (!readyMade && product === "Spot") {
      audit.set("/api/spot-submit", [503]);
      await page.route("**/api/spot-submit", route => route.fulfill({ status: 503, json: { error: "Test delivery unavailable. Try again." } }), { times: 1 });
      await create.click();
      await expect(page.getByText("Test delivery unavailable. Try again.")).toBeVisible();
      await expect(create).toBeEnabled();
    }
    if (!readyMade && product === "Spot") {
      const started = Promise.withResolvers(), release = Promise.withResolvers();
      await page.route("**/api/spot-submit", async route => {
        started.resolve();
        await release.promise;
        await route.continue();
      }, { times: 1 });
      try {
        await create.dblclick();
        await started.promise;
        await expect(progress.getByText("Signed", { exact: true })).toBeVisible();
        await expect(progress.getByText("Submitting your workspace", { exact: true })).toBeVisible();
        await progress.getByRole("button", { name: "Close progress" }).click();
        await expect(page.getByText("Submitting your Spot workspace…", { exact: true })).toBeVisible();
        await expect(page.getByRole("button", { name: "Start over" })).toBeDisabled();
      } finally { release.resolve(); }
    } else {
      await create.click();
    }
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Workspace submitted", { timeout: 20_000 });
    const shareWorkspace = page.getByRole("button", { name: "Share workspace", exact: true });
    await expect(shareWorkspace).toBeVisible();
    if (product === "Spot") {
      expect(wallet.signatures).toContain("personal_sign");
      await expect(create).toHaveCount(0);
      await expect(page.getByRole("button", { name: "View workspace", exact: true })).toBeVisible();
      await shareWorkspace.click();
      const share = page.getByRole("dialog", { name: "Share your DEX" });
      await expect(share.getByRole("img", { name: `${name}. Powered by Orbs.` })).toBeVisible();
      await expect(share.getByRole("button", { name: "Download image" })).toBeEnabled();
      const draft = new URL(await share.getByRole("link", { name: "Share to X" }).getAttribute("href"));
      expect(draft.searchParams.get("text")).toBe(`Introducing ${name}. Powered by Orbs.`);
      expect(draft.searchParams.get("url")).toBe("https://swap.orbs.network/");
      await share.getByRole("button", { name: "Close", exact: true }).click();
    }
    expect(wallet.transactions).toHaveLength(1);
    const db = new Client({ connectionString: process.env.PORTAL_DATABASE_URL });
    await db.connect();
    let record;
    try {
      const { rows } = await db.query("SELECT id, product, partner_id, affiliate_id, details, verified_funding, dex_registration_proof, delivered_at, status FROM workspaces WHERE owner_wallet=$1 AND product=$2", [wallet.address.toLowerCase(), product.toLowerCase()]);
      expect(rows).toHaveLength(1);
      record = rows[0];
      expect(Object.hasOwn(record.details, "contact")).toBe(false);
      const deliveries = await readFile(join(process.env.QA_REGISTRY_DIR, "deliveries.jsonl"), "utf8");
      expect(deliveries.trim().split("\n").map(line => JSON.parse(line)).filter(entry => entry.id === record.id))
        .toEqual([{ id: record.id, hasContact: true }]);
      expect(rows[0].delivered_at).toBeTruthy();
      expect(rows[0].status).toBe("pending");
      if (product === "Perps") {
        expect(rows[0].dex_registration_proof.signature).toMatch(/^0x/);
        expect(rows[0].verified_funding).toBe("deposit");
        expect(wallet.signatures).toContain("eth_signTypedData_v4");
      }
      const paid = product === "Spot"
        ? await db.query("SELECT amount_raw AS amount FROM spot_deposits WHERE tx_hash=$1 AND request_id=$2", [wallet.transactions[0].hash, rows[0].id])
        : await db.query("SELECT transaction_details->>'amountRaw' AS amount FROM perps_deposits WHERE transaction_hash=$1", [wallet.transactions[0].hash]);
      expect(paid.rows).toEqual([{ amount: "0" }]);
    } finally { await db.end(); }
    await page.goto("/workspaces");
    const link = page.getByRole("list", { name: "Your workspaces" }).getByRole("link", { name: new RegExp(name) });
    await link.click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(name);
    await expect(page.getByRole("button", { name: "Overview", exact: true })).toHaveAttribute("aria-pressed", "true");
    if (product === "Spot") {
      await page.reload();
      await expect(page.getByRole("heading", { level: 1 })).toContainText(name);
    }
    await expect(shareWorkspace).toHaveCount(0);
    await checkWorkspace(page, wallet, record, readyMade);
  });
}
