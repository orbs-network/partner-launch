import { test, expect } from "./browser.mjs";

test("local API validates funding queries, JSON requests, session origin and scope", async ({ request }) => {
  const headers = { Origin: process.env.QA_URL };
  const wallet = "0x" + "3".repeat(40);
  const calls = [
    [request.post("/api/workspace-recovery", { headers, data: { address: wallet, requestId: crypto.randomUUID() } }), 401],
    [request.get("/api/spot-status"), 200, { keys: [] }],
    [request.get("/api/perps-deposits?address=" + wallet + "&chainId=42161"), 200, { hasDeposited: false }],
    [request.get("/api/perps-deposits?address=" + wallet + "&chainId=0"), 400],
    [request.get("/api/perps-deposits?address=" + wallet + "&chainId=42161&hash=bad"), 400],
    [request.post("/api/perps-deposits?chainId=42161&address=" + wallet, { headers }), 400],
    [request.post("/api/spot-submit", { headers, data: {} }), 400],
    [request.post("/api/perps-submit", { headers, data: {} }), 400],
    [request.get("/api/wallet-requests?wallet=" + wallet), 200, { requests: [] }],
    [request.get("/api/wallet-requests"), 400],
    [request.get("/api/wallet-requests?wallet=bad"), 400],
    [request.get("/api/wallet-requests?wallet=" + wallet + "&wallet=" + wallet), 400],
    [request.get("/api/wallet-requests?wallet=" + wallet, { headers: { "Sec-Fetch-Site": "cross-site" } }), 403],
    [request.post("/api/wallet-requests", { headers, data: { address: wallet } }), 405],
    [request.get("/api/admin-requests"), 405],
    [request.post("/api/admin-requests", { headers: { Origin: "https://example.test" }, data: { action: "session" } }), 403],
    [request.post("/api/admin-requests", { headers, data: { action: "workspace", id: crypto.randomUUID() } }), 401],
  ];
  for (const [pending, status, json] of calls) {
    const response = await pending;
    expect(response.status(), new URL(response.url()).pathname).toBe(status);
    if (json) expect(await response.json()).toMatchObject(json);
  }
});
