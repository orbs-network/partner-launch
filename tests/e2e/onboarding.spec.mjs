import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { checkWorkspace } from "./workspace.mjs";
import { test, expect, next, connect } from "./browser.mjs";

function dexName(product) {
  return product + " " + [...randomBytes(8)].map(b => String.fromCharCode(97 + b % 26)).join("");
}
async function details(page, name, product, readyMade, entry = "/") {
  await page.goto(entry);
  await page.getByRole("button", { name: product === "Spot" ? "Launch spot" : "Launch perpetuals" }).click();
  await expect(page.getByRole("group", { name: `Choose how to add ${product}` })).toBeVisible();
  await expect(page.getByText(/0\.1 USDC/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Share setup", exact: true })).toHaveCount(0);
  if (product === "Perps") {
    await page.getByRole("button", { name: "View networks" }).click();
    const dialog = page.getByRole("dialog", { name: "Perps networks" });
    await expect(dialog.getByRole("listitem")).toHaveCount(6);
    await expect(dialog.getByText("Coming soon", { exact: true })).toHaveCount(5);
    await page.keyboard.press("Escape");
  }
  await page.getByText(readyMade ? "Use a ready-made UI" : product === "Spot" ? "Add Spot to my DEX with API" : "Integrate the trading API", { exact: true }).click();
  if (product === "Perps") await connect(page);
  else await next(page).click();
  await expect(page.getByRole("heading", { name: "Name your DEX" })).toBeVisible();
  const field = page.getByRole("textbox").first();
  await field.fill("/invalid");
  await next(page).click();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  const contact = page.getByRole("textbox", { name: /contact/i });
  {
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
    await expect(next(page)).toBeDisabled();
    await expect(page.getByRole("radio", { disabled: false })).toHaveCount(1);
    await expect(page.getByRole("radio", { name: /Coming soon/, disabled: true })).toHaveCount(5);
    await expect(page.getByRole("radio", { name: /Plasma|Monad|Sonic/ })).toHaveCount(0);
    await page.getByRole("radio", { name: "Arbitrum One" }).press("Space");
    await next(page).click();
  }
  await expect(page.getByRole("heading", { name: "Set your platform fee" })).toBeVisible();
  if (product === "Spot") {
    const lookup = page.waitForRequest(req => new URL(req.url()).pathname === "/api/spot-payment");
    await connect(page);
    expect((await lookup).postDataJSON().action).toBe("wallet-status");
  }
  await page.getByRole("slider").focus();
  await page.keyboard.press("End");
  await expect(page.getByRole("textbox", { name: /Platform fee/ })).toHaveValue(product === "Spot" ? "1" : "0.100");
  await page.keyboard.press("Home");
  await next(page).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(readyMade ? /build/i : /integration prompt/i);
  const guide = page.getByRole("region", { name: "Setup prompt" });
  await expect(guide.getByText(name, { exact: true })).toBeVisible();
  await expect(guide.getByRole("heading", { name: "How it works" })).toBeVisible();
  await expect(guide.getByRole("button", { name: "Copy setup prompt" })).toHaveAttribute("data-variant", "secondary");
  if (product === "Spot") {
    const trigger = guide.getByRole("button", { name: "View networks" });
    await expect(guide.getByText("Arbitrum One", { exact: true })).toHaveCount(0);
    await trigger.click();
    const networks = page.getByRole("dialog", { name: /networks/i });
    await expect(networks.getByText("Arbitrum One", { exact: true })).toBeVisible();
    await networks.getByRole("button", { name: /close/i }).click();
    await expect(trigger).toBeFocused();
  }
  const idRow = guide.getByRole("term").filter({ hasText: /Dex ID/i });
  const dexIdLabel = await idRow.innerText();
  const dexId = (await idRow.locator("xpath=following-sibling::dd[1]").innerText()).trim();
  if (product === "Perps") expect(dexId).toMatch(/^SP-[A-F0-9]{24}$/);
  else expect(dexId).toBeTruthy();
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true,
    value: { writeText: async text => { window.copiedSetupPrompt = text; } } }));
  await guide.getByRole("button", { name: "Copy setup prompt" }).click();
  await guide.getByRole("button", { name: "View setup prompt" }).click();
  const preview = page.getByRole("dialog", { name: "Setup prompt" });
  const prompt = preview.getByRole("textbox", { name: "Setup prompt" });
  const text = await prompt.inputValue();
  expect(text).toContain(name);
  expect(text).toMatch(new RegExp(`Dex ID: "${dexId}"`, "i"));
  expect(await page.evaluate(() => window.copiedSetupPrompt)).toBe(text);
  await page.evaluate(() => { delete navigator.clipboard; });
  await preview.getByRole("button", { name: "Close Setup prompt" }).click();
  await expect(preview).toBeHidden();
  await expect(guide.getByRole("button", { name: "View setup prompt" })).toBeFocused();
  await next(page).click();
  const review = page.getByRole("region", { name: "Setup review" });
  await expect(review.getByText(dexIdLabel, { exact: true })).toBeVisible();
  await expect(review.getByText(dexId, { exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: /agree/i }).click();
  await next(page).click();
  return dexId;
}

for (const [product, readyMade] of [["Spot", false], ["Perps", false], ["Spot", true], ["Perps", true]]) {
  test(product + (readyMade ? " ready-made UI" : " API") + " deposits " + (product === "Spot" ? "1" : "0.1") + " USDC, restores the deposit and creates one setup", async ({ page, wallet, audit }) => {
    const name = dexName(product);
    if (readyMade && product === "Perps") {
      const code = "SP-" + randomBytes(12).toString("hex").toUpperCase();
      await writeFile(join(process.env.QA_REGISTRY_DIR, wallet.address.toLowerCase() + ".json"), JSON.stringify({ createdCode: { code }, referredUsers: [] }));
    }
    const lookups = [], events = [], depositReads = [];
    page.on("request", request => {
      const path = new URL(request.url()).pathname;
      if (path === "/api/spot-payment" && request.postDataJSON().action === "wallet-status") lookups.push(request.postDataJSON());
      if (path === "/api/rpc") depositReads.push(...[request.postDataJSON()].flat().map(call => call.method));
      if (path === "/api/perps-deposits" && request.method() === "GET") lookups.push(request.url());
      if (path === "/api/perps-deposits" && request.method() === "POST") depositReads.push("record-perps");
      if (path === "/api/spot-payment" && request.postDataJSON().action === "record-transfer") depositReads.push("record-spot");
      if (request.url() === "https://bi.orbs.network/putes/partner-portal" && request.method() === "POST")
        events.push(request.postDataJSON());
    });
    function eventsFor(sessionId) {
      return events.filter(e => e.sessionId === sessionId).sort((a, b) => a.storyStep - b.storyStep).map(e => e.event);
    }
    if (product === "Spot" && readyMade) {
      audit.set("/api/spot-payment", [503]);
      await page.route("**/api/spot-payment", route => route.fulfill({ status: 503, json: { error: "Payment lookup unavailable" } }), { times: 1 });
    }
    if (product === "Perps" && readyMade) {
      audit.set("/api/perps-deposits", [500]);
      await page.route("**/api/perps-deposits?*", route => route.fulfill({ status: 500, json: { error: "Deposit history unavailable" } }), { times: 1 });
    }
    const promptDexId = await details(page, name, product, readyMade);
    if (product === "Spot") expect(lookups).toEqual([{ action: "wallet-status", address: wallet.address }]);
    const create = page.getByRole("button", { name: "Submit setup", exact: true });
    await expect(create).toBeDisabled();
    const feeCard = page.getByRole("region", { name: product === "Spot" ? "1. Submit deployment fee" : "1. Fund your trading account" });
    const amount = feeCard.getByText("USDC", { exact: true });
    const network = feeCard.getByText("Arbitrum One", { exact: true });
    await expect(network).toBeVisible();
    const amountBox = await amount.boundingBox(), networkBox = await network.boundingBox();
    const coinBox = await feeCard.locator('img[src="/usdc.svg"]').boundingBox();
    const badgeBox = await feeCard.getByRole("definition").boundingBox();
    expect(networkBox.x).toBeGreaterThanOrEqual(amountBox.x + amountBox.width);
    expect(Math.abs(badgeBox.y + badgeBox.height - coinBox.y - coinBox.height)).toBeLessThan(1);
    if (product === "Spot") {
      await expect(feeCard).toContainText(/\b1\s*USDC/);
      await expect(feeCard).toContainText("Arbitrum");
      await expect(create).toHaveAccessibleDescription("Available after payment");
    }
    const deposit = page.getByRole("button", { name: product === "Spot" ? "Submit fee" : "Deposit", exact: true });
    if (readyMade) {
      await expect(page.getByText(/We couldn’t verify your payment/)).toHaveCount(0);
      await expect(page.getByRole("button", { name: /Check payment|Retry deposit check/ })).toHaveCount(0);
      await expect(deposit).toBeEnabled();
      expect(wallet.transactions).toHaveLength(0);
    }
    expect(events.map(e => e.event)).toEqual(["app-visit"]);
    expect(depositReads).not.toContain("eth_getLogs");
    expect(depositReads).not.toContain("eth_getTransactionReceipt");
    const firstVisit = events[0].sessionId;
    if (readyMade) await page.evaluate(() => window.selectTestChain("0x1"));
    if (!readyMade) {
      wallet.reject("eth_sendTransaction");
      await deposit.click();
      await expect(page.getByText(product === "Spot" ? /payment cancelled/i : /cancelled the wallet request/i).first()).toBeVisible();
      expect(wallet.transactions).toHaveLength(0);
      await expect(create).toBeDisabled();
    }
    const releaseLookup = Promise.withResolvers();
    if (product === "Spot" && readyMade) {
      await page.route("**/api/spot-payment", async route => {
        await releaseLookup.promise;
        await route.continue();
      }, { times: 1 });
    }
    const releasePayment = wallet.hold("eth_sendTransaction");
    try {
      await deposit.click();
      if (product === "Spot" && readyMade) {
        await expect(page.getByRole("dialog").getByLabel("Checking fee payment")).toBeVisible();
        releaseLookup.resolve();
      }
      await expect(page.locator('main button[aria-busy="true"] svg.animate-spin')).toHaveCount(1);
      const label = product === "Spot" ? "Checking payment status" : "Checking deposit status";
      await expect(page.getByRole("dialog")).toBeVisible();
      await expect(page.locator(`[role="status"][aria-label="${label}"]`)).toHaveCount(0);
      await expect(page.locator(product === "Spot" ? '[aria-label="Spot setup"]' : '[aria-label="Partner setup"]')).toBeVisible();
    } finally { releaseLookup.resolve(); releasePayment(); }
    await expect(create).toBeEnabled({ timeout: 30_000 });
    if (product === "Spot") await expect(feeCard.getByRole("status")).toHaveText("Payment confirmed");
    expect(wallet.transactions.map(t => t.kind)).toEqual([product.toLowerCase()]);
    const action = product === "Spot" ? "spot-fee-transfer" : "trading-deposit";
    await expect.poll(() => eventsFor(firstVisit)).toEqual(["app-visit",
      ...(!readyMade ? [action + "-request", action + "-failed"] : []),
      action + "-request", action + "-broadcast", action + "-success"]);
    expect(events.find(e => e.event === action + "-success")).toMatchObject({
      product: product.toLowerCase(), transactionHash: wallet.transactions[0].hash, paymentState: "confirmed",
    });
    if (product === "Spot" && !readyMade) {
      // Restore a paid draft from the former separate submission screen.
      await page.evaluate(address => {
        const key = "partner-portal-spot-draft-v1:" + address.toLowerCase();
        const draft = JSON.parse(localStorage.getItem(key));
        localStorage.setItem(key, JSON.stringify({ ...draft, step: "submit" }));
      }, wallet.address);
    }
    const beforeReload = lookups.length;
    const readsBeforeReload = depositReads.length;
    expect(beforeReload).toBe(readyMade ? 2 : 1); // Retry only the failed initial lookup.
    if (product === "Spot") {
      const db = new Client({ connectionString: process.env.PORTAL_DATABASE_URL });
      await db.connect();
      try {
        const { rows } = await db.query("SELECT tx_hash, verified_at, request_id, partner_id FROM spot_deposits WHERE owner_wallet=$1", [wallet.address.toLowerCase()]);
        expect(rows).toEqual([{ tx_hash: wallet.transactions[0].hash, verified_at: expect.any(Date), request_id: null, partner_id: null }]);
      } finally { await db.end(); }
      await page.addInitScript(() => {
        window.setupHeadings = [];
        new MutationObserver(() => {
          for (const h of document.querySelectorAll("h1")) if (h.offsetHeight) window.setupHeadings.push(h.textContent);
        }).observe(document, { subtree: true, childList: true, characterData: true });
      });
    }
    const paymentPath = product === "Spot" ? "/api/spot-payment" : "/api/perps-deposits";
    const resumePayment = Promise.withResolvers();
    await page.route("**" + paymentPath + (product === "Spot" ? "" : "?*"), async route => {
      await resumePayment.promise;
      await route.continue();
    }, { times: 1 });
    const skeleton = page.getByRole("status", { name: product === "Spot" ? "Checking payment status" : "Checking deposit status" });
    try {
      await Promise.all([
        page.waitForRequest(req => new URL(req.url()).pathname === paymentPath),
        page.reload({ waitUntil: "domcontentloaded" }),
      ]);
      await expect(skeleton).toBeVisible();
      await expect(feeCard).toBeHidden();
      await expect(create).toBeHidden();
    } finally {
      resumePayment.resolve();
    }
    await expect(create).toBeEnabled({ timeout: 20_000 });
    await expect(skeleton).toBeHidden();
    expect(depositReads.slice(readsBeforeReload)).toEqual([]);
    if (product === "Spot") {
      await expect(feeCard.getByRole("status")).toHaveText("Payment confirmed");
      await expect(deposit).toHaveCount(0);
      expect(lookups.length).toBe(beforeReload + 1);
      expect(await page.evaluate(() => window.setupHeadings)).not.toContain("How would you like to add spot trading?");
    }
    const visits = () => events.filter(e => e.event === "app-visit");
    await expect.poll(() => visits().length).toBe(2);
    const secondVisit = visits()[1].sessionId;
    expect(secondVisit).not.toBe(firstVisit);
    expect(eventsFor(secondVisit)).toEqual(["app-visit"]);
    const progress = page.getByRole("dialog", { name: "Submit setup", exact: true });
    if (!readyMade || product === "Spot") {
      const method = product === "Perps" ? "eth_signTypedData_v4" : "personal_sign";
      wallet.reject(method);
      const release = wallet.hold(method);
      try {
        await create.click();
        await expect(page.locator('main button[aria-busy="true"] svg.animate-spin')).toHaveCount(1);
        if (product === "Spot") {
          await expect(progress.getByText("Sign in wallet", { exact: true })).toBeVisible();
          await expect(progress).toContainText("This will connect your new DEX to the Spot trading engine.");
          await progress.getByRole("button", { name: "Close progress" }).click();
          await page.getByRole("button", { name: "View submission progress" }).click();
          await expect(progress.getByText("Awaiting signature", { exact: true })).toBeVisible();
        }
      } finally { release(); }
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
        await expect(progress.getByText("Submitting…", { exact: true })).toBeVisible();
        await expect(progress.getByText("Submitting your setup", { exact: true })).toBeVisible();
        await progress.getByRole("button", { name: "Close progress" }).click();
        await expect(page.getByText("Submitting your Spot setup…", { exact: true })).toBeVisible();
        await expect(page.getByRole("button", { name: "Start over" })).toBeDisabled();
      } finally { release.resolve(); }
    } else {
      await create.click();
    }
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Setup submitted", { timeout: 20_000 });
    const failedSubmission = ["deposit-step-submit-request", "submission-failed"];
    await expect.poll(() => eventsFor(secondVisit)).toEqual(["app-visit",
      ...(!readyMade || product === "Spot" ? failedSubmission : []),
      ...(!readyMade && product === "Spot" ? failedSubmission : []),
      "deposit-step-submit-request", "submission-success"]);
    const shareWorkspace = page.getByRole("button", { name: "Share setup", exact: true });
    await expect(shareWorkspace).toBeVisible();
    if (product === "Spot") {
      expect(lookups).toHaveLength(beforeReload + 1);
      expect(wallet.signatures).toContain("personal_sign");
      await expect(create).toHaveCount(0);
      await expect(page.getByRole("button", { name: "View setup", exact: true })).toBeVisible();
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
      expect(product === "Perps" ? record.affiliate_id : record.partner_id).toBe(promptDexId);
      expect(Object.hasOwn(record.details, "contact")).toBe(false);
      const deliveries = await readFile(join(process.env.QA_REGISTRY_DIR, "deliveries.jsonl"), "utf8");
      expect(deliveries.trim().split("\n").map(line => JSON.parse(line)).filter(entry => entry.id === record.id))
        .toEqual([{ id: record.id, hasContact: true }]);
      expect(rows[0].delivered_at).toBeTruthy();
      expect(rows[0].status).toBe("pending");
      if (product === "Perps") {
        expect(rows[0].dex_registration_proof.signature).toMatch(/^0x/);
        expect(rows[0].verified_funding).toBeNull();
        expect(wallet.signatures).toContain("eth_signTypedData_v4");
      }
      const paid = product === "Spot"
        ? await db.query("SELECT amount_raw AS amount FROM spot_deposits WHERE tx_hash=$1 AND request_id=$2", [wallet.transactions[0].hash, rows[0].id])
        : await db.query("SELECT transaction_details->>'amountRaw' AS amount FROM perps_deposits WHERE transaction_hash=$1", [wallet.transactions[0].hash]);
      expect(paid.rows).toEqual([{ amount: product === "Spot" ? "1000000" : "100000" }]);
    } finally { await db.end(); }
    await page.goto("/setups");
    const link = page.getByRole("list", { name: "Your setups" }).getByRole("link", { name: new RegExp(name) });
    await link.click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(name);
    await expect(page.getByRole("button", { name: "Overview", exact: true })).toHaveAttribute("aria-pressed", "true");
    if (product === "Spot") {
      await page.reload();
      await expect(page.getByRole("heading", { level: 1 })).toContainText(name);
    }
    const paymentLink = page.getByRole("link", { name: new RegExp(wallet.transactions[0].hash) });
    await expect(paymentLink).toHaveText(wallet.transactions[0].hash.slice(0, 8) + "..." + wallet.transactions[0].hash.slice(-8));
    await expect(paymentLink).toHaveAttribute("href", "https://arbiscan.io/tx/" + wallet.transactions[0].hash);
    const paymentLabel = product === "Spot" ? "Fee transaction" : "Deposit transaction";
    await page.getByRole("button", { name: "About " + paymentLabel }).click();
    const paymentHelp = page.getByRole("dialog", { name: paymentLabel + " help" });
    await expect(paymentHelp).toContainText(product === "Spot" ? "one-time deployment fee" : "collateral");
    await page.keyboard.press("Escape");
    await expect(paymentHelp).toBeHidden();
    const expectedVisits = product === "Spot" ? 4 : 3;
    await expect.poll(() => visits().length).toBe(expectedVisits);
    for (const visit of visits().slice(2)) expect(eventsFor(visit.sessionId)).toEqual(["app-visit"]);
    await expect(shareWorkspace).toHaveCount(0);
    await checkWorkspace(page, wallet, record, readyMade);
  });
}

for (const product of ["Spot", "Perps"]) {
  test(product + " requires a new wallet transaction after an unrecorded transfer", async ({ page, wallet, audit }) => {
    const spot = product === "Spot";
    const path = spot ? "/api/spot-payment" : "/api/perps-deposits";
    const rejected = Promise.withResolvers();
    const checking = Promise.withResolvers(), resume = Promise.withResolvers();
    let interrupt = true, writes = 0, reads = 0;
    audit.set(path, [503]);
    await page.route(url => url.pathname === path, async route => {
      const req = route.request();
      if (req.method() === "POST" && (!spot || req.postDataJSON().action === "record-transfer")) {
        writes++;
        if (interrupt) {
          await route.fulfill({ status: 503, json: { error: "Recording interrupted" } });
          rejected.resolve();
          return;
        }
        expect(spot ? req.postDataJSON().hash : new URL(req.url()).searchParams.get("hash")).toBe(wallet.transactions[1]?.hash);
        checking.resolve();
        await resume.promise;
      }
      await route.continue();
    });
    page.on("request", req => { if (new URL(req.url()).pathname === "/api/rpc") reads++; });
    await details(page, dexName(product), product, false);
    await page.getByRole("button", { name: spot ? "Submit fee" : "Deposit", exact: true }).click();
    await rejected.promise;
    expect(wallet.transactions).toHaveLength(1);
    const firstHash = wallet.transactions[0].hash;
    await page.evaluate(({ address, firstHash }) => {
      localStorage.setItem("perps-broadcast-deposit-v1:42161:" + address.toLowerCase(), firstHash);
      window.location.hash = "spot-payment=" + firstHash;
    }, { address: wallet.address, firstHash });
    interrupt = false;
    const before = { reads, writes };
    await page.reload();
    const pay = page.getByRole("button", { name: spot ? "Submit fee" : "Deposit", exact: true });
    await expect(page.getByRole("button", { name: /check payment|retry deposit check/i })).toHaveCount(0);
    await expect(pay).toBeEnabled();
    if (spot) await expect(page.getByText(/resume your earlier payment|fee payment was recovered/i)).toHaveCount(0);
    const create = page.getByRole("button", { name: "Submit setup", exact: true });
    await expect(create).toBeDisabled();
    expect({ reads, writes }).toEqual(before);
    wallet.reject("eth_sendTransaction");
    await pay.click();
    await expect(page.getByText(spot ? /payment cancelled/i : /cancelled the wallet request/i).first()).toBeVisible();
    await expect(create).toBeDisabled();
    expect(writes).toBe(before.writes);
    try {
      await pay.click();
      await checking.promise;
      await expect(page.getByRole("dialog", { name: "Recover deposit" })).toHaveCount(0);
      await expect(page.getByRole("textbox", { name: "Deposit transaction hash" })).toHaveCount(0);
    } finally { resume.resolve(); }
    await expect(create).toBeEnabled({ timeout: 30_000 });
    expect(writes).toBeGreaterThan(before.writes);
    expect(wallet.transactions).toHaveLength(2);
    expect(wallet.transactions[1].hash).not.toBe(firstHash);
  });
}

for (const product of ["Spot", "Perps"]) {
  test(product + " setup survives unconfirmed team delivery and reload", async ({ page, wallet, audit }) => {
    let telemetryPosts = 0;
    audit.set("/putes/partner-portal", [503]);
    await page.route("https://bi.orbs.network/putes/partner-portal", route => {
      const preflight = route.request().method() === "OPTIONS";
      if (!preflight) telemetryPosts++;
      return route.fulfill({ status: preflight ? 204 : 503, headers: {
        "access-control-allow-origin": "*", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "Content-Type, Accept",
      } });
    });
    const name = "Delivery fixture " + dexName(product);
    await details(page, name, product, false);
    await page.getByRole("button", { name: product === "Spot" ? "Submit fee" : "Deposit", exact: true }).click();
    const create = page.getByRole("button", { name: "Submit setup", exact: true });
    await expect(create).toBeEnabled({ timeout: 30_000 });
    const submitted = page.waitForResponse(response => new URL(response.url()).pathname === "/api/" + product.toLowerCase() + "-submit");
    await create.click();
    expect(await (await submitted).json()).toMatchObject({ created: true, delivered: false });
    await expect(page.getByRole("heading", { name: "Setup submitted" })).toBeVisible();
    await expect(page.getByText(/Team notification is pending/).first()).toBeVisible();
    await page.goto("/setups");
    const row = page.getByRole("list", { name: "Your setups" }).getByRole("link", { name: new RegExp(name) });
    await expect(row).toContainText("Setup saved");
    await page.reload();
    await row.click();
    await expect(page.getByText(/Team notification is pending/).first()).toBeVisible();
    expect(wallet.transactions).toHaveLength(1);
    expect(telemetryPosts).toBeGreaterThan(0);
  });
}

for (const product of ["Perps", "Spot"]) {
  test(product + " applies a manual credit when the owner signs the setup", async ({ page, wallet }) => {
    const db = new Client({ connectionString: process.env.PORTAL_DATABASE_URL });
    await db.connect();
    const owner = wallet.address.toLowerCase(), kind = product.toLowerCase();
    try {
      if (product === "Spot") await details(page, dexName(product), product, false, "/?skip-tg=true");
      const spot = kind === "spot", table = spot ? "spot_deposits" : "perps_deposits";
      // A credit migrated from the original unsigned ledger can still be claimed.
      await db.query(`INSERT INTO ${table} (id, credit_grant_id, owner_wallet, chain_id, credit_amount_usdc,
          credit_granted_by, credit_granted_at, ${spot ? "token_address, amount_raw" : "verified_at"})
        SELECT id, id, $1, 42161, 0.1, 'fixture@orbs.com', now(), ${spot ? "$2, 100000" : "NULL"}
        FROM gen_random_uuid() AS id`, spot ? [owner, process.env.QA_TOKEN] : [owner]);
      if (product === "Spot") await page.reload(); // Load the credit granted after the initial wallet lookup.
      else await details(page, dexName(product), product, false, "/?skip-tg=true");
      await expect(page.getByText(product === "Spot" ? "Deployment fee covered by credit" : "Deposit covered by credit")).toBeVisible();
      const paymentReads = [];
      page.on("request", req => { if (new URL(req.url()).pathname === "/api/spot-payment") paymentReads.push(req.url()); });
      const submitted = page.waitForResponse(res => new URL(res.url()).pathname === "/api/" + kind + "-submit");
      await page.getByRole("button", { name: "Submit setup", exact: true }).click();
      expect(await (await submitted).json()).toMatchObject({ delivered: false, notificationSkipped: true });
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Setup submitted", { timeout: 20_000 });
      await expect(page.getByText(/Team notification is pending/)).toHaveCount(0);
      expect(paymentReads).toHaveLength(0);
      expect(wallet.transactions).toHaveLength(0);
      expect(wallet.signatures).toContain(product === "Spot" ? "personal_sign" : "eth_signTypedData_v4");
      const { rows } = await db.query(`SELECT w.product, w.owner_wallet, w.status, w.verified_funding, c.id, w.details
        FROM ${table} c JOIN workspaces w ON w.id=c.request_id WHERE c.credit_grant_id IS NOT NULL AND c.owner_wallet=$1`, [owner]);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ product: kind, owner_wallet: owner, status: "pending", details: { manualCreditId: rows[0].id } });
      if (product === "Perps") expect(rows[0].verified_funding).toBe("manual_credit");
      const receipts = await db.query("SELECT id FROM perps_deposits WHERE owner_wallet=$1 AND transaction_hash IS NOT NULL UNION ALL SELECT id FROM spot_deposits WHERE owner_wallet=$1 AND tx_hash IS NOT NULL", [owner]);
      expect(receipts.rows).toHaveLength(0);
      const statusPath = spot ? "/api/spot-status" : "/api/perps-status";
      await Promise.all([
        page.waitForResponse(res => new URL(res.url()).pathname === statusPath && res.ok(), { timeout: 15_000 }),
        page.goto("/setups?id=" + rows[0].id),
      ]);
      await expect(page.getByText(/Team notification is pending/)).toHaveCount(0);
    } finally { await db.end(); }
  });
}
