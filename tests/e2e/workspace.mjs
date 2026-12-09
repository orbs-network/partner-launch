import { randomUUID } from "node:crypto";
import { stringToHex } from "viem";
import { spotCancelMessage } from "../../src/features/pending-requests/spot-cancel-proof.ts";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "@playwright/test";

export async function checkWorkspace(page, wallet, row, readyMade) {
  const spot = row.product === "spot";
  const ownerUrl = page.url();
  const workspaceHeading = page.getByRole("heading", { level: 1, name: row.details.appName });
  await page.reload();
  await expect(workspaceHeading).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.evaluate(address => window.selectTestAccount(address), wallet.alternate);
  await page.goto(ownerUrl);
  await expect(page.getByRole("heading", { name: "Workspace not found" })).toBeVisible();
  await expect(workspaceHeading).toHaveCount(0);
  await page.getByRole("main").getByRole("link", { name: "My workspaces", exact: true }).click();
  await expect(page.getByRole("heading", { name: "No workspaces yet" })).toBeVisible();
  await page.evaluate(address => window.selectTestAccount(address), wallet.address);
  const ownedLink = page.getByRole("list", { name: "Your workspaces" }).getByRole("link", { name: new RegExp(row.details.appName) });
  await ownedLink.click();
  await expect(workspaceHeading).toBeVisible();
  const prompt = page.getByRole("button", { name: spot && !readyMade ? "Integrate Spot" : "API integration", exact: true });
  await prompt.click();
  await expect(page.getByRole("dialog")).toContainText(/integration|API/i);
  await page.keyboard.press("Escape");
  await expect(prompt).toBeFocused();

  if (readyMade && !spot) {
    await page.getByRole("button", { name: "Add URL" }).click();
    const dialog = page.getByRole("dialog");
    const url = dialog.getByRole("textbox");
    await url.fill("invalid");
    const save = dialog.getByRole("button", { name: "Save URL" });
    await save.click();
    await expect(url).toHaveAttribute("aria-invalid", "true");
    await url.fill("https://qa.example.test/trade");
    await save.click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Change website URL" })).toBeVisible();
    expect(wallet.signatures).toContain("personal_sign");
  }

  if (spot) {
    let available = false;
    const adapter = "0x" + "1".repeat(40);
    await page.route("https://order-sink-v2.orbs.network/status", route => route.fulfill({ json: { chains: available ? [
      { chainId: 42161, exchanges: [{ name: row.partner_id, address: adapter }] }] : [] } }));
    await page.route("https://order-sink-v2.orbs.network/orders?**", route => {
      expect(new URL(route.request().url()).searchParams.get("exchange")).toBe(adapter);
      return route.fulfill({ json: { orders: [{ hash: "0x" + "5".repeat(64), timestamp: new Date(Date.now() - 60_000).toISOString(),
        exchangeAdapter: adapter, totalUSDAmount: "125", metadata: { status: "open", chunkSummary: { success: 0 } },
        order: { witness: { chainId: 42161 } } }] } });
    });
    await page.getByRole("button", { name: "Analytics", exact: true }).click();
    await expect(page.getByRole("heading", { name: /Order history isn’t available/ })).toBeVisible();
    available = true;
    await page.getByRole("button", { name: "Check availability" }).click();
    const activity = page.getByRole("region", { name: "Placed orders value", exact: true });
    await expect(activity).toContainText("125");
    await activity.getByRole("button", { name: /7D|Past 7 days/i }).click();
    await expect(page).toHaveURL(/range-order-value=7d/);
  } else {
    // Simulate publication by the independent referral registry after the initial submission.
    await writeFile(join(process.env.QA_REGISTRY_DIR, wallet.address.toLowerCase() + ".json"),
      JSON.stringify({ createdCode: { code: row.affiliate_id }, referredUsers: [] }));
    const summary = page.waitForResponse(response => response.url().includes("/api/perps-affiliate-analytics?") && response.status() === 200);
    await page.getByRole("button", { name: "Analytics", exact: true }).click();
    const data = await (await summary).json();
    expect(data.affiliateId).toBe(row.affiliate_id);
    expect(data.referralCount).toBe(0);
    await expect(page.getByRole("heading", { name: "Traders", exact: true })).toBeVisible();
  }
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(row.details.appName);
  if (spot && !readyMade) {
    const fields = { address: wallet.address, origin: process.env.QA_URL, requestId: row.id, issuedAt: new Date().toISOString(), nonce: randomUUID() };
    const headers = { Origin: process.env.QA_URL };
    const data = { requestId: row.id, partnerId: row.partner_id, feesWallet: wallet.address, appName: row.details.appName };
    expect((await page.request.post("/api/spot-cancel", { headers, data })).status()).toBe(403);
    const signature = await page.evaluate(args => window.ethereum.request({ method: "personal_sign", params: args }),
      [stringToHex(spotCancelMessage(fields)), wallet.address]);
    const reply = await page.request.post("/api/spot-cancel", { headers, data: { ...data, proof: { ...fields, signature } } });
    expect(await reply.json()).toMatchObject({ delivered: true });
    await page.goto("/workspaces");
    await expect(page.getByRole("heading", { name: "No workspaces yet" })).toBeVisible();
  }
}
