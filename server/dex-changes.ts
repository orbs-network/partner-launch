import type { IncomingMessage, ServerResponse } from "node:http";
import { fetchPerpsDexChanges } from "./perps-dex-changes.js";
import { fetchSpotDexChanges } from "./spot-dex-changes.js";

export async function dexChangesHandler(request: IncomingMessage, response: ServerResponse): Promise<void> {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "GET") { response.setHeader("Allow", "GET"); response.writeHead(405).end(JSON.stringify({ error: "Use GET." })); return; }
  const params = new URL(request.url ?? "", "http://localhost").searchParams;
  const products = params.getAll("product");
  if (products.length !== 1 || (products[0] !== "spot" && products[0] !== "perps")) { response.writeHead(400).end(JSON.stringify({ error: "Choose a product." })); return; }
  try {
    const changes = products[0] === "spot" ? await fetchSpotDexChanges() : await fetchPerpsDexChanges();
    response.setHeader("Cache-Control", "public, max-age=0, s-maxage=300, stale-while-revalidate=60");
    response.writeHead(200).end(JSON.stringify({ changes }));
  } catch { response.writeHead(503).end(JSON.stringify({ error: "DEX changes are unavailable. Try again." })); }
}
