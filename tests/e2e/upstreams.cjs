// Only injected into the isolated Next server. Never send registrations, telemetry or Telegram messages off-machine.
const { appendFileSync, existsSync, readdirSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const fetchLocal = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
  if (url.hostname === "127.0.0.1") return fetchLocal(input, init);
  if (url.hostname === "raw.githubusercontent.com" && url.pathname.endsWith("/config.json")) return Response.json({ "*": {} });
  if (url.href === "https://www.googleapis.com/oauth2/v3/certs") {
    return Response.json({ keys: [{ ...JSON.parse(process.env.QA_GOOGLE_PUBLIC), kid: "local", alg: "RS256", use: "sig" }] });
  }
  if (url.hostname === "api.telegram.org" && url.pathname.endsWith("/sendMessage")) {
    const message = JSON.parse(init.body);
    if (message.chat_id !== "-123" || !message.text) throw new Error("Unexpected local team notification");
    if (message.text.includes("Delivery fixture ")) return Response.json({ ok: false }, { status: 503 });
    const href = message.reply_markup?.inline_keyboard?.[0]?.[0]?.url;
    if (href) {
      const id = new URL(href).pathname.split("/").at(-1);
      appendFileSync(join(process.env.QA_REGISTRY_DIR, "deliveries.jsonl"), JSON.stringify({ id, hasContact: message.text.includes("qa@example.test") }) + "\n");
    }
    return Response.json({ ok: true, result: { message_id: 1 } });
  }
  if (url.hostname === "github.com" && url.pathname.endsWith("/commits/main.atom")) {
    return new Response("<feed><entry><id>Commit/" + "a".repeat(40) + "</id><title>Local Spot release</title><updated>2026-12-01T00:00:00Z</updated></entry></feed>");
  }
  if (url.hostname === "raw.githubusercontent.com" && url.pathname.endsWith("/docs/changelog.md")) {
    return new Response("| Date | Change | Invariant and coverage |\n|---|---|---|\n| 2026-12-01 | Local Perps release | QA fixture |");
  }
  if (url.hostname === "api.bi.orbs.network" && url.pathname.endsWith("/_search")) {
    return Response.json({ timed_out: false, _shards: { failed: 0 }, aggregations: { contributors: { buckets: [] } } });
  }
  if (url.hostname === "perps-api.orbs.network") {
    if (url.pathname === "/api/v1/config" && init?.method === "OPTIONS") return new Response(null, { status: 403 });
    if (url.pathname.endsWith("/partner-registry")) return Response.json({ schemaVersion: 1, lanes: [{
      partnerId: "global", chainId: "42161", status: "enabled", contractAddress: process.env.QA_ROLLUP,
      collateralAddress: process.env.QA_TOKEN, collateralDecimals: 6,
    }] });
    if (url.pathname.includes("/referrals/user/")) {
      const wallet = url.pathname.split("/").at(-1).toLowerCase();
      if (!/^0x[0-9a-f]{40}$/.test(wallet)) throw new Error("Invalid fixture wallet");
      const file = join(process.env.QA_REGISTRY_DIR, wallet + ".json");
      return Response.json(existsSync(file) ? JSON.parse(readFileSync(file)) : { createdCode: null });
    }
    if (url.pathname.includes("/referrals/check/")) {
      // Published codes come from the same per-wallet registry files that the analytics lookups read.
      const code = url.pathname.split("/").at(-1);
      const owner = readdirSync(process.env.QA_REGISTRY_DIR).filter(name => /^0x[0-9a-f]{40}\.json$/.test(name))
        .find(name => JSON.parse(readFileSync(join(process.env.QA_REGISTRY_DIR, name))).createdCode?.code === code);
      return Response.json(owner ? { valid: true, code, partnerId: "global", creatorAddress: owner.slice(0, -5) } : { valid: false, code, partnerId: "global" });
    }
  }
  throw new Error("Unconfigured upstream in local test: " + url.hostname + url.pathname);
};
