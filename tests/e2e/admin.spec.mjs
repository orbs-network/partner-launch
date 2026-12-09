import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { importJWK, SignJWT } from "jose";
import { test, expect } from "./browser.mjs";

test("admin verifies the identity provider, searches, opens a record, and signs out", async ({ page, context, request, audit }) => {
  const headers = { Origin: process.env.QA_URL };
  expect((await request.post("/api/admin-requests", { headers, data: { action: "list", search: "", page: 0 } })).status()).toBe(401);
  const id = randomUUID(), name = "Admin fixture " + id.slice(0, 8);
  const db = new Client({ connectionString: process.env.PORTAL_DATABASE_URL });
  await db.connect();
  await db.query("INSERT INTO workspaces (id, product, access_token_hash, details, owner_wallet, partner_id, delivered_at) VALUES ($1,'spot',$2,$3,$4,$5,now())",
    [id, "a".repeat(64), { appName: name }, "0x" + "2".repeat(40), "qa" + id.slice(0, 8)]);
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
  await page.goto("/admin");
  const signIn = page.getByRole("button", { name: "Continue with test Google account" });
  audit.set("/api/admin-requests", [403]);
  await signIn.click();
  await expect(page.getByText("Sign in with your Orbs Google Workspace account.", { exact: true }).last()).toBeVisible();
  domain = "orbs.com";
  await signIn.click();
  await expect(page.getByRole("heading", { name: "All workspaces" })).toBeVisible();
  await page.getByRole("searchbox").fill(name);
  await page.getByRole("button", { name: "Search workspaces" }).click();
  await page.getByRole("link", { name, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(id));
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve workspace" })).toHaveCount(0);
  await expect(page.getByText("qa@orbs.com", { exact: true }).last()).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("searchbox")).toHaveValue(name);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(signIn).toBeVisible();
  expect((await page.request.post("/api/admin-requests", { headers, data: { action: "list", search: "", page: 0 } })).status()).toBe(401);
});
