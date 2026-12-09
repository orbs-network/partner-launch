import { readBoundedJson } from "./bounded-json.js";
import { fetchRead } from "../src/lib/fetch-read.js";
import type { IncomingMessage, ServerResponse } from "node:http";

const SOURCE = "https://raw.githubusercontent.com/orbs-network/spot/master/config.json";
const MAX_BYTES = 512 * 1024;
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const address = (value: unknown) => typeof value === "string" && /^0x[0-9a-fA-F]{40}$/.test(value) && !/^0x0{40}$/i.test(value);

/** Extract public DEX keys only; a key match does not establish ownership or activation. */
export function spotConfigDexKeys(data: unknown): string[] {
  if (!isRecord(data) || !isRecord(data["*"])) throw new Error("Invalid Spot config");
  const keys = new Set<string>();
  for (const [chain, value] of Object.entries(data)) {
    if (chain !== "*" && !/^[1-9]\d*$/.test(chain)) continue;
    if (!isRecord(value)) throw new Error("Invalid Spot config");
    if (value.dex === undefined) continue;
    if (!isRecord(value.dex)) throw new Error("Invalid Spot DEX entries");
    for (const [key, entry] of Object.entries(value.dex)) {
      if (!isRecord(entry) || typeof entry.type !== "string" || !entry.type || !address(entry.adapter) || !address(entry.fee))
        throw new Error("Invalid Spot DEX entry");
      keys.add(key);
    }
  }
  return [...keys];
}

async function loadSpotConfigDexKeys(): Promise<string[]> {
  const upstream = await fetchRead(SOURCE, { headers: { Accept: "application/json" }, cache: "no-store" });
  if (!upstream.ok) throw new Error("Config unavailable");
  return spotConfigDexKeys(await readBoundedJson(upstream, MAX_BYTES));
}

// Share successful public configuration briefly. Reservation can force a fresh read; failed fetches are never cached.
let cached: { keys: string[]; expires: number } | undefined;
let pending: Promise<string[]> | undefined;
export async function fetchSpotConfigDexKeys(refresh = false): Promise<string[]> {
  if (!refresh && cached && cached.expires > Date.now()) return [...cached.keys];
  if (!pending) {
    pending = loadSpotConfigDexKeys().then(keys => {
      cached = { keys, expires: Date.now() + 10_000 };
      return keys;
    }).finally(() => { pending = undefined; });
  }
  return [...await pending];
}

export async function spotConfigStatusHandler(request: IncomingMessage, response: ServerResponse) {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "GET") { response.setHeader("Allow", "GET"); response.writeHead(405).end(); return; }
  try {
    const keys = await fetchSpotConfigDexKeys();
    response.writeHead(200).end(JSON.stringify({ keys }));
  } catch {
    response.writeHead(502).end(JSON.stringify({ error: "Spot configuration is temporarily unavailable." }));
  }
}
