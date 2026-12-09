import { test as base, expect } from "@playwright/test";
import { localOrigin } from "./server.mjs";
import { installWallet } from "./wallet.mjs";

/** Keep a browser context on the local test services and record unexpected errors from one of its pages. */
export async function auditContext(context, page) {
  const errors = [], expectedStatuses = new Map();
  const local = new URL(process.env.QA_URL).origin;
  await context.routeWebSocket(/.*/, socket => {
    const target = new URL(socket.url());
    if (target.hostname === "127.0.0.1") socket.connectToServer();
    else socket.close();
  });
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin === local) return route.continue();
    if (url.hostname === "bi.orbs.network" || url.href.startsWith("https://pulse.walletconnect.org/e") || url.href.startsWith("https://api.web3modal.org/appkit/v1/config")) return route.fulfill({ json: {} });
    if (url.protocol === "data:" || url.protocol === "blob:") return route.continue();
    errors.push("Unconfigured external browser request " + url.hostname + url.pathname);
    return route.abort();
  });
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", msg => {
    if (msg.type() === "error" && !/^Failed to load resource/.test(msg.text())) errors.push(msg.text());
  });
  page.on("response", response => {
    const path = new URL(response.url()).pathname;
    if (response.status() >= 400 && !expectedStatuses.get(path)?.includes(response.status())) errors.push(response.status() + " " + path);
  });
  page.on("requestfailed", req => {
    if (!/ABORTED|cancelled|CANCELLED|aborted|NS_BINDING_ABORTED/.test(req.failure()?.errorText ?? ""))
      errors.push("Request failed " + new URL(req.url()).pathname + " " + req.failure()?.errorText);
  });
  return { errors, expectedStatuses };
}

export const test = base.extend({
  baseURL: localOrigin,
  audit: [async ({ context, page }, use) => {
    const { errors, expectedStatuses } = await auditContext(context, page);
    await use(expectedStatuses);
    if (test.info().status === "failed" || test.info().status === "timedOut") {
      console.log("Browser at failure:", (await page.locator("body").innerText({ timeout: 1500 }).catch(() => "")).slice(-2300));
    }
    expect(errors).toEqual([]);
  }, { auto: true }],
  wallet: async ({ context }, use) => use(await installWallet(context)),
});
export { expect };
export const next = page => page.getByRole("button", { name: /^Next(?: step)?$/i });
export async function connect(page) {
  await page.getByRole("button", { name: /^Connect wallet(?: & continue)?$/i }).last().click();
  await page.getByRole("button", { name: /QA Wallet/ }).first().click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
