import type { IncomingMessage, ServerResponse } from "node:http";
import type { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { requestDatabase } from "./request-database.js";

export async function addDexChange(db: Pool, data: Record<string, unknown>, admin: string): Promise<boolean> {
  const { product, title, description } = data;
  if ((product !== "spot" && product !== "perps") || typeof title !== "string" || !title.trim() || title.trim().length > 120 ||
      typeof description !== "string" || !description.trim() || description.trim().length > 2000) return false;
  await db.query("INSERT INTO portal_dex_changes (id, product, title, description, change_date, created_by) VALUES ($1, $2, $3, $4, CURRENT_DATE, $5)",
    [randomUUID(), product, title.trim(), description.trim(), admin.toLowerCase()]);
  return true;
}

export async function dexChangesHandler(request: IncomingMessage, response: ServerResponse, database?: Pool): Promise<void> {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "GET") { response.setHeader("Allow", "GET"); response.writeHead(405).end(JSON.stringify({ error: "Use GET." })); return; }
  const params = new URL(request.url ?? "", "http://localhost").searchParams;
  const products = params.getAll("product");
  if (products.length !== 1 || (products[0] !== "spot" && products[0] !== "perps")) { response.writeHead(400).end(JSON.stringify({ error: "Choose a product." })); return; }
  try {
    const result = await (database ?? requestDatabase()).query<{ id: string; title: string; description: string; date: string }>(
      "SELECT id, title, description, to_char(change_date, 'YYYY-MM-DD') AS date FROM portal_dex_changes WHERE product = $1 ORDER BY change_date DESC, created_at DESC, id DESC", [products[0]]);
    response.writeHead(200).end(JSON.stringify({ changes: result.rows }));
  } catch { response.writeHead(503).end(JSON.stringify({ error: "DEX changes are unavailable. Try again." })); }
}
