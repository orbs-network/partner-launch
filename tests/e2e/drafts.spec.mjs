import { test, expect, connect, next } from "./browser.mjs";

for (const product of ["Spot", "Perps"]) {
  test(product + " scopes unfinished DEX names to each wallet", async ({ page, wallet }) => {
    await page.goto("/");
    await connect(page);
    const start = page.getByRole("button", { name: product === "Spot" ? "Launch spot" : "Launch perpetuals" });
    const choose = page.getByText("Use a ready-made UI", { exact: true });
    await start.click();
    await choose.click();
    await next(page).click();
    const field = page.getByRole("textbox").first();
    await field.fill("First DEX");
    await page.evaluate(address => window.selectTestAccount(address), wallet.alternate);
    // A new wallet may start at the product chooser or at its integration choice.
    await expect(start.or(choose)).toBeVisible();
    if (await start.isVisible()) await start.click();
    await choose.click();
    await next(page).click();
    await expect(field).toHaveValue("");
    await field.fill("Second DEX");
    await page.evaluate(address => window.selectTestAccount(address), wallet.address);
    if (await start.isVisible()) await start.click();
    await expect(field).toHaveValue("First DEX");
    await page.reload();
    await expect(field).toHaveValue("First DEX");
    expect(wallet.transactions).toHaveLength(0);
  });
}

test("signed-out workspaces survive a wallet-picker cancellation; appearance persists", async ({ page }) => {
  await page.goto("/workspaces");
  await page.getByRole("main").getByRole("button", { name: "Connect wallet" }).click();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Connect the wallet you set up with" })).toBeVisible();
  await page.getByRole("button", { name: /Appearance/ }).click();
  await page.getByRole("menuitemradio", { name: "Dark" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Appearance: Dark" })).toBeVisible();
});

test("a wallet with an existing non-SP referral cannot start another Perps registration", async ({ page, wallet }) => {
  const { writeFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  await writeFile(join(process.env.QA_REGISTRY_DIR, wallet.address.toLowerCase() + ".json"),
    JSON.stringify({ createdCode: { code: "EXISTING" }, referredUsers: [] }));
  await page.goto("/?setup=perps&debug=true");
  await page.getByText("Integrate the trading API", { exact: true }).click();
  await connect(page);
  await expect(page.getByRole("dialog", { name: /already has a referral code/ })).toContainText("EXISTING");
  await page.keyboard.press("Escape");
  await expect(next(page)).toBeDisabled();
  expect(wallet.signatures).toHaveLength(0);
  expect(wallet.transactions).toHaveLength(0);
});

test("Spot keeps edits in the tab when draft storage is full", async ({ page }) => {
  await page.addInitScript(() => {
    const put = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key.startsWith("partner-portal-spot-draft")) throw new DOMException("Storage full", "QuotaExceededError");
      return put.call(this, key, value);
    };
  });
  await page.goto("/?setup=spot");
  await page.getByText("Use a ready-made UI", { exact: true }).click();
  await next(page).click();
  await expect(page.getByText(/We can’t save progress in this browser/)).toBeVisible();
  await page.getByRole("textbox").first().fill("Temporary DEX");
  await next(page).click();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("textbox").first()).toHaveValue("Temporary DEX");
});
